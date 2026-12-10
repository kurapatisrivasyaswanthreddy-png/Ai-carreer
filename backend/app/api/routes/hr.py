"""HR: selection approvals, offer templates, offer lifecycle (with Agent 21), email history and reports."""

import uuid

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.agents.base import Requester
from app.agents.communication import RecruitmentCommunicationAgent
from app.api import serializers
from app.api.deps import CandidateUser, CurrentUser, DbSession, HRUser, Page, client_ip
from app.models.agent import AgentWorkflow
from app.models.application import Application, ApplicationStatus
from app.models.interview import Interview
from app.models.job import Job
from app.models.recruitment import EmailDeliveryLog, EmailNotification, Offer, OfferResponse, OfferTemplate, SelectionApproval
from app.models.user import User, UserRole
from app.orchestration.runtime import run_agent
from app.schemas.api import OfferGenerate, OfferRespond, SelectionDecision, TemplateCreate
from app.services import recruitment as svc
from app.services import storage
from app.services.applications import pipeline_counts
from app.services.audit import record_event

router = APIRouter(tags=["hr", "offers"])


def _run_agent21(db, hr: User, payload: dict) -> dict:
    """Run Agent 21 through the agent runtime so the action is recorded like every other agent execution."""
    wf = AgentWorkflow(workflow_type=f"agent21_{payload['event']}", requested_by_id=hr.id, status="running", input_data={k: str(v) for k, v in payload.items() if k != "terms"},
                       routed_agents=["agent_21_recruitment_communication"])
    db.add(wf)
    db.commit()
    res = run_agent(db, RecruitmentCommunicationAgent(), wf.id, Requester(user_id=hr.id, role="hr", company_id=svc.hr_company_id(hr)), payload, task_type=payload["event"])
    wf.status = "completed" if res["envelope"] else "failed"
    wf.final_report = {"agent_21": res["envelope"].model_dump(mode="json") if res["envelope"] else None, "error": res["error"]}
    db.commit()
    if res["envelope"] is None:
        raise HTTPException(res.get("error_code") or status.HTTP_422_UNPROCESSABLE_ENTITY, res["error"])
    return res["envelope"].output_data | {"warnings": res["envelope"].warnings, "workflow_id": str(wf.id)}


# ---------------- selections ----------------
@router.get("/hr/selections/pending")
def pending_selections(hr: HRUser, db: DbSession):
    cid = svc.hr_company_id(hr)
    decided = select(SelectionApproval.application_id)
    rows = db.execute(select(Application, Job, User).join(Job, Job.id == Application.job_id).join(User, User.id == Application.candidate_id)
                      .where(Job.company_id == cid, Application.status.in_([ApplicationStatus.SHORTLISTED, ApplicationStatus.INTERVIEW]), Application.id.notin_(decided))
                      .order_by(Application.updated_at.desc())).all()
    out = []
    for app, job, cand in rows:
        ivs = db.scalars(select(Interview).where(Interview.application_id == app.id)).all()
        out.append({"application_id": str(app.id), "candidate_name": cand.full_name, "job_title": job.title, "status": app.status.value,
                    "interviews": [{"round": i.round_name, "status": i.status, "rating": i.rating, "recommendation": i.recommendation} for i in ivs]})
    return out


@router.post("/hr/selections/{application_id}/approve")
def approve_selection(application_id: uuid.UUID, body: SelectionDecision, hr: HRUser, request: Request, db: DbSession):
    a = svc.approve_selection(db, hr, application_id, body.decision, body.justification, body.evidence_reviewed, client_ip(request))
    db.commit()
    return {"id": str(a.id), "application_id": str(a.application_id), "decision": a.decision, "approved_by_id": str(a.approved_by_id), "created_at": a.created_at.isoformat()}


@router.get("/hr/selections")
def selections(hr: HRUser, db: DbSession):
    cid = svc.hr_company_id(hr)
    rows = db.execute(select(SelectionApproval, Application, Job, User).join(Application, Application.id == SelectionApproval.application_id)
                      .join(Job, Job.id == Application.job_id).join(User, User.id == Application.candidate_id).where(Job.company_id == cid)
                      .order_by(SelectionApproval.created_at.desc())).all()
    offered = set(db.scalars(select(Offer.application_id)))
    return [{"id": str(s.id), "application_id": str(a.id), "candidate_name": u.full_name, "job_title": j.title, "decision": s.decision, "justification": s.justification,
             "created_at": s.created_at.isoformat(), "has_offer": a.id in offered} for s, a, j, u in rows]


# ---------------- templates ----------------
def _template(t: OfferTemplate) -> dict:
    return {"id": str(t.id), "name": t.name, "version": t.version, "body": t.body, "employment_conditions": t.employment_conditions, "is_approved": t.is_approved,
            "created_at": t.created_at.isoformat()}


@router.get("/hr/templates")
def list_templates(hr: HRUser, db: DbSession):
    return [_template(t) for t in db.scalars(select(OfferTemplate).where(OfferTemplate.company_id == svc.hr_company_id(hr)).order_by(OfferTemplate.name, OfferTemplate.version.desc()))]


@router.get("/hr/templates/default-body")
def default_body(_hr: HRUser):
    return {"body": svc.DEFAULT_TEMPLATE_BODY, "placeholders": sorted(svc.TEMPLATE_FIELDS)}


@router.post("/hr/templates", status_code=status.HTTP_201_CREATED)
def create_template(body: TemplateCreate, hr: HRUser, db: DbSession):
    svc.validate_template(body.body)
    cid = svc.hr_company_id(hr)
    version = (db.scalar(select(func.max(OfferTemplate.version)).where(OfferTemplate.company_id == cid, OfferTemplate.name == body.name)) or 0) + 1
    t = OfferTemplate(company_id=cid, name=body.name, version=version, body=body.body, employment_conditions=body.employment_conditions, created_by_id=hr.id)
    db.add(t)
    db.commit()
    return _template(t)


@router.post("/hr/templates/{template_id}/approve")
def approve_template(template_id: uuid.UUID, hr: HRUser, request: Request, db: DbSession):
    t = db.get(OfferTemplate, template_id)
    if t is None or t.company_id != svc.hr_company_id(hr):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found")
    t.is_approved, t.approved_by_id = True, hr.id
    record_event(db, "offer_template.approved", user_id=hr.id, ip_address=client_ip(request), details={"template_id": str(t.id)})
    db.commit()
    return _template(t)


# ---------------- offers ----------------
@router.post("/offers/generate", status_code=status.HTTP_201_CREATED)
def generate_offer(body: OfferGenerate, hr: HRUser, request: Request, db: DbSession):
    terms = body.model_dump(exclude={"application_id", "template_id"}, mode="json")
    out = _run_agent21(db, hr, {"event": "selection_approved", "hr_user_id": str(hr.id), "application_id": str(body.application_id),
                                "template_id": str(body.template_id), "terms": terms, "ip": client_ip(request)})
    offer = db.get(Offer, uuid.UUID(out["offer_id"]))
    return serializers.offer(offer) | {"agent": out}


@router.get("/offers")
def list_offers(user: CurrentUser, db: DbSession, page: Page):
    stmt = select(Offer).options(selectinload(Offer.application).selectinload(Application.job), selectinload(Offer.template)).join(Application, Application.id == Offer.application_id)
    if user.role == UserRole.CANDIDATE:
        stmt = stmt.where(Application.candidate_id == user.id, Offer.status.notin_(["draft", "authorized", "send_failed"]))
    elif user.role == UserRole.HR:
        stmt = stmt.join(Job, Job.id == Application.job_id).where(Job.company_id == svc.hr_company_id(user))
    else:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
    rows = db.scalars(stmt.order_by(Offer.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    out = []
    for o in rows:
        cand = db.get(User, o.application.candidate_id)
        out.append(serializers.offer(o, include_letter=False) | {"candidate_name": cand.full_name, "job_title": o.application.job.title, "company_name": o.application.job.company_name})
    return out


def _offer_for_user(db, user: User, offer_id: uuid.UUID) -> Offer:
    o = db.scalar(select(Offer).options(selectinload(Offer.application).selectinload(Application.job), selectinload(Offer.template)).where(Offer.id == offer_id))
    if o is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    if user.role == UserRole.CANDIDATE:
        if o.application.candidate_id != user.id or o.status.value in ("draft", "authorized", "send_failed"):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    elif user.role == UserRole.HR:
        if o.application.job.company_id != svc.hr_company_id(user):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    else:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    return o


@router.get("/offers/{offer_id}")
def get_offer(offer_id: uuid.UUID, user: CurrentUser, db: DbSession):
    o = _offer_for_user(db, user, offer_id)
    out = serializers.offer(o)
    resp = db.scalar(select(OfferResponse).where(OfferResponse.offer_id == o.id))
    out["response"] = {"decision": resp.decision, "reason": resp.reason, "at": resp.created_at.isoformat()} if resp else None
    if user.role == UserRole.HR:
        emails = db.scalars(select(EmailNotification).where(EmailNotification.offer_id == o.id)).all()
        out["emails"] = [{"id": str(e.id), "status": e.status, "provider": e.provider, "attempts": e.attempts, "sent_at": e.sent_at.isoformat() if e.sent_at else None} for e in emails]
        out["candidate_name"] = db.get(User, o.application.candidate_id).full_name
    return out


@router.get("/offers/{offer_id}/pdf")
def offer_pdf(offer_id: uuid.UUID, user: CurrentUser, db: DbSession):
    o = _offer_for_user(db, user, offer_id)
    if not o.pdf_path:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No PDF for this offer")
    return FileResponse(storage.resolve(o.pdf_path), media_type="application/pdf", filename=f"offer-{o.id}.pdf", headers={"Cache-Control": "no-store"})


@router.post("/offers/{offer_id}/approve")
def authorize_offer(offer_id: uuid.UUID, hr: HRUser, request: Request, db: DbSession):
    o = svc.authorize_offer(db, hr, offer_id, client_ip(request))
    db.commit()
    return serializers.offer(_offer_for_user(db, hr, o.id))


@router.post("/offers/{offer_id}/send")
def send_offer(offer_id: uuid.UUID, hr: HRUser, request: Request, db: DbSession):
    out = _run_agent21(db, hr, {"event": "offer_authorized", "hr_user_id": str(hr.id), "offer_id": str(offer_id), "ip": client_ip(request)})
    return out


@router.post("/offers/{offer_id}/withdraw")
def withdraw_offer(offer_id: uuid.UUID, hr: HRUser, request: Request, db: DbSession):
    o = svc.withdraw_offer(db, hr, offer_id, client_ip(request))
    db.commit()
    return {"id": str(o.id), "status": o.status.value}


@router.post("/offers/{offer_id}/respond")
def respond(offer_id: uuid.UUID, body: OfferRespond, user: CandidateUser, request: Request, db: DbSession):
    o = svc.respond(db, user, offer_id, body.decision, body.reason, client_ip(request))
    db.commit()
    out = {"id": str(o.id), "status": o.status.value}
    if o.status.value == "accepted":
        out["joining"] = {"joining_date": o.joining_date.isoformat(), "reporting_location": o.reporting_location, "hr_contact_name": o.hr_contact_name, "hr_contact_email": o.hr_contact_email}
    return out


# ---------------- email ----------------
@router.get("/notifications/email-history")
def email_history(hr: HRUser, db: DbSession, page: Page):
    cid = svc.hr_company_id(hr)
    rows = db.scalars(select(EmailNotification).join(Offer, Offer.id == EmailNotification.offer_id).join(Application, Application.id == Offer.application_id)
                      .join(Job, Job.id == Application.job_id).where(Job.company_id == cid).order_by(EmailNotification.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{"id": str(e.id), "offer_id": str(e.offer_id), "to_email": e.to_email, "subject": e.subject, "status": e.status, "provider": e.provider, "attempts": e.attempts,
             "sent_at": e.sent_at.isoformat() if e.sent_at else None, "created_at": e.created_at.isoformat(),
             "log": [{"event": l.event, "detail": l.detail, "at": l.created_at.isoformat()} for l in db.scalars(select(EmailDeliveryLog).where(EmailDeliveryLog.email_id == e.id).order_by(EmailDeliveryLog.created_at))]}
            for e in rows]


@router.get("/notifications/email-status")
def email_status(hr: HRUser, db: DbSession):
    cid = svc.hr_company_id(hr)
    rows = db.execute(select(EmailNotification.status, func.count()).join(Offer, Offer.id == EmailNotification.offer_id).join(Application, Application.id == Offer.application_id)
                      .join(Job, Job.id == Application.job_id).where(Job.company_id == cid).group_by(EmailNotification.status)).all()
    from app.core.config import get_settings

    return {"backend": get_settings().email_backend, "counts": {s: n for s, n in rows}}


# ---------------- analytics ----------------
@router.get("/hr/analytics")
def hr_analytics(hr: HRUser, db: DbSession):
    cid = svc.hr_company_id(hr)
    offers = db.execute(select(Offer.status, func.count()).join(Application, Application.id == Offer.application_id).join(Job, Job.id == Application.job_id)
                        .where(Job.company_id == cid).group_by(Offer.status)).all()
    oc = {s.value: n for s, n in offers}
    sent_total = sum(oc.get(k, 0) for k in ("sent", "accepted", "declined", "expired"))
    decisions = dict(db.execute(select(SelectionApproval.decision, func.count()).join(Application).join(Job, Job.id == Application.job_id).where(Job.company_id == cid).group_by(SelectionApproval.decision)).all())
    return {"pipeline": pipeline_counts(db, company_id=cid), "offers": oc, "selection_decisions": decisions,
            "offer_acceptance_rate": round(oc.get("accepted", 0) / sent_total, 3) if sent_total else None}
