"""HR selection approval and the offer lifecycle.

Invariants (enforced here and by database constraints):
  1. An offer can only be generated for an application with an HR `approved` SelectionApproval.
  2. An offer can only be sent after a (possibly different) HR user authorises it.
  3. One live offer per application (partial unique index) and one selection email per offer (unique idempotency key).
  4. All letter content comes from the approved template and HR-entered offer terms; missing terms block generation.
"""

from __future__ import annotations

import html
import string
import uuid
from datetime import UTC, date, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.email import sender
from app.email.offer_pdf import render_offer_pdf
from app.models.application import Application, ApplicationStatus as S, ApplicationStatusHistory
from app.models.job import Job
from app.models.recruitment import (
    EmailDeliveryLog,
    EmailNotification,
    Offer,
    OfferResponse,
    OfferStatus,
    OfferTemplate,
    SelectionApproval,
)
from app.models.user import Company, User, UserRole
from app.services import storage
from app.services.audit import record_event
from app.services.notifications import notify

TEMPLATE_FIELDS = {"candidate_name", "company_name", "designation", "salary", "joining_date", "reporting_location", "response_deadline", "hr_contact_name", "hr_contact_email"}
REQUIRED_TERMS = ["designation", "salary_amount", "salary_currency", "joining_date", "reporting_location", "response_deadline", "hr_contact_name", "hr_contact_email"]

DEFAULT_TEMPLATE_BODY = (
    "Dear {candidate_name},\n\n"
    "We are pleased to offer you the position of {designation} at {company_name}.\n\n"
    "Salary: {salary}\nJoining date: {joining_date}\nReporting location: {reporting_location}\n\n"
    "Please confirm your acceptance by {response_deadline} through the candidate portal.\n\n"
    "For questions, contact {hr_contact_name} ({hr_contact_email}).\n\n"
    "Sincerely,\nHuman Resources Department\n{company_name}"
)


def validate_template(body: str) -> None:
    fields = {f for _, f, _, _ in string.Formatter().parse(body) if f}
    unknown = fields - TEMPLATE_FIELDS
    if unknown:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Unknown template placeholders: {', '.join(sorted(unknown))}")


def hr_company_id(hr: User) -> uuid.UUID:
    cid = hr.staff_profile.company_id if hr.staff_profile else None
    if cid is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Your HR account is not linked to a company")
    return cid


def application_for_hr(db: Session, hr: User, application_id: uuid.UUID) -> tuple[Application, Job]:
    app = db.get(Application, application_id)
    job = db.get(Job, app.job_id) if app else None
    if app is None or job is None or job.company_id != hr_company_id(hr):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    return app, job


def approve_selection(db: Session, hr: User, application_id: uuid.UUID, decision: str, justification: str, evidence: dict[str, Any], ip: str | None) -> SelectionApproval:
    if hr.role != UserRole.HR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only HR users can approve selections")
    app, job = application_for_hr(db, hr, application_id)
    if app.status not in (S.SHORTLISTED, S.INTERVIEW):
        raise HTTPException(status.HTTP_409_CONFLICT, "Only shortlisted or interviewed candidates can be selected")
    if decision not in ("approved", "rejected"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "decision must be approved or rejected")
    approval = SelectionApproval(application_id=app.id, approved_by_id=hr.id, decision=decision, justification=justification, evidence_reviewed=evidence)
    db.add(approval)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A selection decision already exists for this application") from None
    if decision == "rejected":
        db.add(ApplicationStatusHistory(application_id=app.id, from_status=app.status.value, to_status=S.REJECTED.value, changed_by_id=hr.id, note="HR selection decision"))
        app.status = S.REJECTED
        notify(db, app.candidate_id, "application.status", "Application update", f"Your application for {job.title} was not successful this time.", "/candidate/applications")
    record_event(db, f"hr.selection_{decision}", user_id=hr.id, ip_address=ip, details={"application_id": str(app.id)})
    return approval


def generate_offer(db: Session, hr: User, application_id: uuid.UUID, template_id: uuid.UUID, terms: dict[str, Any]) -> Offer:
    """Agent 21 step 1: draft the offer from approved data. Caller must be HR of the job's company."""
    app, job = application_for_hr(db, hr, application_id)
    approval = db.scalar(select(SelectionApproval).where(SelectionApproval.application_id == app.id))
    if approval is None or approval.decision != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "No approved HR selection exists for this application; an offer cannot be generated")
    template = db.get(OfferTemplate, template_id)
    if template is None or template.company_id != job.company_id or not template.is_approved:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "An approved offer template of this company is required")
    missing = [k for k in REQUIRED_TERMS if terms.get(k) in (None, "")]
    if missing:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Missing approved employment terms: {', '.join(missing)}. The agent will not invent them.")
    if terms["response_deadline"] < date.today() or terms["joining_date"] < terms["response_deadline"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Response deadline must be in the future and before the joining date")

    candidate = db.get(User, app.candidate_id)
    company = db.get(Company, job.company_id)
    salary = f"{terms['salary_currency']} {terms['salary_amount']:,.2f} per {terms.get('salary_period', 'annual').replace('annual', 'year').replace('monthly', 'month')}"
    values = {
        "candidate_name": candidate.full_name, "company_name": company.name, "designation": terms["designation"], "salary": salary,
        "joining_date": terms["joining_date"].strftime("%d %B %Y"), "reporting_location": terms["reporting_location"],
        "response_deadline": terms["response_deadline"].strftime("%d %B %Y"), "hr_contact_name": terms["hr_contact_name"], "hr_contact_email": terms["hr_contact_email"],
    }
    letter = template.body.format(**values)
    offer = Offer(application_id=app.id, selection_approval_id=approval.id, template_id=template.id, status=OfferStatus.DRAFT,
                  designation=terms["designation"], salary_amount=terms["salary_amount"], salary_currency=terms["salary_currency"],
                  salary_period=terms.get("salary_period", "annual"), joining_date=terms["joining_date"], reporting_location=terms["reporting_location"],
                  response_deadline=terms["response_deadline"], hr_contact_name=terms["hr_contact_name"], hr_contact_email=terms["hr_contact_email"],
                  letter_text=letter, created_by_id=hr.id)
    db.add(offer)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An active offer already exists for this application") from None
    pdf = render_offer_pdf(company.name, letter, template.employment_conditions)
    offer.pdf_path, offer.pdf_sha256 = storage.save_bytes("offers", pdf, ".pdf")
    record_event(db, "offer.generated", user_id=hr.id, details={"offer_id": str(offer.id), "application_id": str(app.id), "agent": "agent_21_recruitment_communication"})
    return offer


def offer_for_hr(db: Session, hr: User, offer_id: uuid.UUID) -> tuple[Offer, Application, Job]:
    offer = db.get(Offer, offer_id)
    if offer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    app, job = application_for_hr(db, hr, offer.application_id)
    return offer, app, job


def authorize_offer(db: Session, hr: User, offer_id: uuid.UUID, ip: str | None) -> Offer:
    """Human gate 2."""
    if hr.role != UserRole.HR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only HR users can authorise offers")
    offer, _app, _job = offer_for_hr(db, hr, offer_id)
    if offer.status != OfferStatus.DRAFT:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Offer is {offer.status.value}; only drafts can be authorised")
    offer.status = OfferStatus.AUTHORIZED
    offer.authorized_by_id = hr.id
    offer.authorized_at = datetime.now(UTC)
    record_event(db, "offer.authorized", user_id=hr.id, ip_address=ip, details={"offer_id": str(offer.id)})
    return offer


def selection_email(offer: Offer, company: Company, candidate: User) -> tuple[str, str, str]:
    salary = f"{offer.salary_currency} {offer.salary_amount:,.2f} per {'year' if offer.salary_period == 'annual' else 'month'}"
    subject = f"Congratulations! You Have Been Selected – {offer.designation}"
    text = (
        f"Dear {candidate.full_name},\n\nCongratulations!\n\n"
        f"We are pleased to inform you that you have been officially selected for the position of {offer.designation} at {company.name}.\n\n"
        "Following the recruitment process and evaluation, we are delighted to offer you this opportunity.\n\n"
        f"Selection Details:\n\n- Position: {offer.designation}\n- Company: {company.name}\n- Salary: {salary}\n"
        f"- Joining Date: {offer.joining_date.strftime('%d %B %Y')}\n- Reporting Location: {offer.reporting_location}\n\n"
        f"Please review your attached offer letter and confirm your acceptance by {offer.response_deadline.strftime('%d %B %Y')}.\n\n"
        "For any questions, please contact our HR department.\n\nBest regards,\n\nHuman Resources Department\n" + company.name
    )
    e = html.escape
    rows = "".join(f"<li><strong>{e(k)}:</strong> {e(v)}</li>" for k, v in [
        ("Position", offer.designation), ("Company", company.name), ("Salary", salary),
        ("Joining Date", offer.joining_date.strftime("%d %B %Y")), ("Reporting Location", offer.reporting_location)])
    body_html = (
        f"<p>Dear {e(candidate.full_name)},</p><p><strong>Congratulations!</strong></p>"
        f"<p>We are pleased to inform you that you have been officially selected for the position of <strong>{e(offer.designation)}</strong> at {e(company.name)}.</p>"
        "<p>Following the recruitment process and evaluation, we are delighted to offer you this opportunity.</p>"
        f"<p>Selection Details:</p><ul>{rows}</ul>"
        f"<p>Please review your attached offer letter and confirm your acceptance by <strong>{e(offer.response_deadline.strftime('%d %B %Y'))}</strong>.</p>"
        f"<p>For any questions, please contact our HR department.</p><p>Best regards,<br>Human Resources Department<br>{e(company.name)}</p>"
    )
    return subject, text, body_html


def send_offer(db: Session, hr: User, offer_id: uuid.UUID, ip: str | None) -> EmailNotification:
    """Agent 21 step 2: send the selection email exactly once, only for an HR-authorised offer."""
    offer, app, job = offer_for_hr(db, hr, offer_id)
    db.refresh(offer, with_for_update=True)
    if offer.status not in (OfferStatus.AUTHORIZED, OfferStatus.SEND_FAILED) or offer.authorized_by_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The offer must be authorised by HR before it can be sent")
    approval = db.get(SelectionApproval, offer.selection_approval_id)
    if approval is None or approval.decision != "approved":
        raise HTTPException(status.HTTP_409_CONFLICT, "Selection approval missing")
    key = f"offer:{offer.id}:selection"
    email = db.scalar(select(EmailNotification).where(EmailNotification.idempotency_key == key))
    if email and email.status in ("sent", "logged", "sending"):
        raise HTTPException(status.HTTP_409_CONFLICT, "The selection email for this offer has already been sent")
    candidate = db.get(User, app.candidate_id)
    company = db.get(Company, job.company_id)
    subject, text, body_html = selection_email(offer, company, candidate)
    if email is None:
        email = EmailNotification(idempotency_key=key, offer_id=offer.id, recipient_user_id=candidate.id, to_email=candidate.email, subject=subject,
                                  body_text=text, body_html=body_html, attachment_path=offer.pdf_path, provider="pending", status="sending", authorized_by_id=offer.authorized_by_id)
        db.add(email)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            raise HTTPException(status.HTTP_409_CONFLICT, "The selection email for this offer has already been sent") from None
    else:
        email.status = "sending"
    email.attempts += 1
    db.add(EmailDeliveryLog(email_id=email.id, event="attempt", detail=f"attempt {email.attempts}"))
    db.commit()  # persist the 'sending' lock before contacting the mail server

    attachment = storage.resolve(offer.pdf_path) if offer.pdf_path else None
    result = sender.send(candidate.email, subject, text, body_html, attachment)
    email.provider = result.provider
    email.provider_message_id = result.message_id
    email.status = result.status
    db.add(EmailDeliveryLog(email_id=email.id, event=result.status, detail=result.detail))
    if result.status in ("sent", "logged"):
        email.sent_at = datetime.now(UTC)
        offer.status = OfferStatus.SENT
        offer.sent_at = email.sent_at
        db.add(ApplicationStatusHistory(application_id=app.id, from_status=app.status.value, to_status=S.OFFERED.value, changed_by_id=hr.id, note="Offer sent by Agent 21 after HR authorisation"))
        app.status = S.OFFERED
        notify(db, candidate.id, "offer.received", "You have an offer", f"{company.name} has sent you an offer for {offer.designation}.", f"/candidate/offers/{offer.id}")
    else:
        offer.status = OfferStatus.SEND_FAILED
        notify(db, hr.id, "offer.send_failed", "Offer email failed", f"Sending the offer to {candidate.full_name} failed: {result.detail}", f"/hr/offers/{offer.id}")
    record_event(db, "offer.email_" + result.status, user_id=hr.id, ip_address=ip, details={"offer_id": str(offer.id), "email_id": str(email.id), "provider": result.provider})
    return email


def respond(db: Session, candidate: User, offer_id: uuid.UUID, decision: str, reason: str | None, ip: str | None) -> Offer:
    offer = db.get(Offer, offer_id)
    app = db.get(Application, offer.application_id) if offer else None
    if offer is None or app is None or app.candidate_id != candidate.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    if offer.status != OfferStatus.SENT:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This offer is {offer.status.value} and cannot be answered")
    if offer.response_deadline < date.today():
        offer.status = OfferStatus.EXPIRED
        db.commit()
        raise HTTPException(status.HTTP_409_CONFLICT, "The response deadline has passed")
    if decision not in ("accepted", "declined"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "decision must be accepted or declined")
    db.add(OfferResponse(offer_id=offer.id, candidate_id=candidate.id, decision=decision, reason=reason, ip_address=ip))
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You have already responded to this offer") from None
    offer.status = OfferStatus.ACCEPTED if decision == "accepted" else OfferStatus.DECLINED
    new = S.OFFER_ACCEPTED if decision == "accepted" else S.OFFER_DECLINED
    db.add(ApplicationStatusHistory(application_id=app.id, from_status=app.status.value, to_status=new.value, changed_by_id=candidate.id))
    app.status = new
    for uid in {offer.created_by_id, offer.authorized_by_id} - {None}:
        notify(db, uid, f"offer.{decision}", f"Offer {decision}", f"{candidate.full_name} has {decision} the offer for {offer.designation}.", f"/hr/offers/{offer.id}")
    record_event(db, f"offer.{decision}", user_id=candidate.id, ip_address=ip, details={"offer_id": str(offer.id)})
    return offer


def withdraw_offer(db: Session, hr: User, offer_id: uuid.UUID, ip: str | None) -> Offer:
    offer, _app, _job = offer_for_hr(db, hr, offer_id)
    if offer.status in (OfferStatus.ACCEPTED, OfferStatus.DECLINED, OfferStatus.WITHDRAWN):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Offer is already {offer.status.value}")
    offer.status = OfferStatus.WITHDRAWN
    record_event(db, "offer.withdrawn", user_id=hr.id, ip_address=ip, details={"offer_id": str(offer.id)})
    return offer
