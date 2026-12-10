"""Recruiter (and HR) company, jobs, applicants, interviews and pipeline."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.api import serializers
from app.api.deps import DbSession, Page, RecruiterOrHR, client_ip
from app.api.workflow_helpers import run_agent_workflow
from app.models.application import Application, ApplicationStatus
from app.models.interview import Interview, InterviewSchedule
from app.models.job import Job, JobSkill, JobStatus
from app.models.resume import ResumeVersion
from app.models.user import Company, RecruiterProfile, User
from app.schemas.api import CompanyUpsert, InterviewAssessment, InterviewSchedule as ScheduleBody, JobCreate, JobUpdate
from app.services import applications as app_service
from app.services import jobs as job_service
from app.services.audit import record_event
from app.services.notifications import notify
from app.services.resumes import effective_parsed

router = APIRouter(prefix="/recruiter", tags=["recruiter"])


def _company_id(user: User) -> uuid.UUID:
    cid = user.staff_profile.company_id if user.staff_profile else None
    if cid is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Set up your company profile first")
    return cid


def _company(c: Company) -> dict:
    return {"id": str(c.id), "name": c.name, "website": c.website, "industry": c.industry, "location": c.location, "description": c.description,
            "hr_contact_email": c.hr_contact_email, "is_verified": c.is_verified}


@router.get("/company")
def get_company(user: RecruiterOrHR, db: DbSession):
    cid = user.staff_profile.company_id if user.staff_profile else None
    return _company(db.get(Company, cid)) if cid else None


@router.put("/company")
def upsert_company(body: CompanyUpsert, user: RecruiterOrHR, request: Request, db: DbSession):
    profile = user.staff_profile or RecruiterProfile(user_id=user.id)
    db.add(profile)
    data = body.model_dump(mode="json")
    if profile.company_id:
        c = db.get(Company, profile.company_id)
        for k, v in data.items():
            setattr(c, k, v)
    else:
        if db.scalar(select(Company.id).where(func.lower(Company.name) == body.name.lower())):
            raise HTTPException(status.HTTP_409_CONFLICT, "A company with this name already exists. Ask an administrator to add you to it.")
        c = Company(**data, created_by_id=user.id, is_verified=False)
        db.add(c)
        db.flush()
        profile.company_id = c.id
    record_event(db, "company.updated", user_id=user.id, ip_address=client_ip(request), details={"company_id": str(c.id)})
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Company name already in use") from None
    return _company(c)


@router.get("/jobs")
def my_jobs(user: RecruiterOrHR, db: DbSession, page: Page):
    cid = _company_id(user)
    rows = db.scalars(select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill)).where(Job.company_id == cid).order_by(Job.created_at.desc()).limit(page.limit).offset(page.offset)).unique().all()
    counts = dict(db.execute(select(Application.job_id, func.count()).where(Application.job_id.in_([j.id for j in rows]), Application.status != ApplicationStatus.SAVED).group_by(Application.job_id)).all())
    return [{**serializers.job(j), "applicant_count": counts.get(j.id, 0)} for j in rows]


@router.post("/jobs", status_code=status.HTTP_201_CREATED)
def create_job(body: JobCreate, user: RecruiterOrHR, db: DbSession):
    company = db.get(Company, _company_id(user))
    data = body.model_dump(mode="json")
    data["application_deadline"] = body.application_deadline
    job, meta = job_service.create_job(db, data, user.id, company)
    db.commit()
    db.refresh(job)
    return {**serializers.job(job, full=True), **meta}


@router.patch("/jobs/{job_id}")
def update_job(job_id: uuid.UUID, body: JobUpdate, user: RecruiterOrHR, db: DbSession):
    job = db.get(Job, job_id)
    if job is None or job.company_id != _company_id(user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    if job.status == JobStatus.REMOVED:
        raise HTTPException(status.HTTP_409_CONFLICT, "This job was removed by moderation")
    if body.status:
        job.status = JobStatus(body.status)
    if body.application_deadline is not None:
        job.application_deadline = body.application_deadline
    if body.description:
        from app.ai.embeddings import embed_one
        from app.ai.fairness import scan_text

        job.description = body.description
        job.content_hash = job_service.content_hash(job.title, job.company_name, job.description, job.location)
        job.embedding = embed_one(job_service.job_text(job))
        if scan_text(body.description):
            from app.models.job import VerificationStatus

            job.verification_status = VerificationStatus.FLAGGED
    db.commit()
    db.refresh(job)
    return serializers.job(job, full=True)


@router.get("/applications")
def applications(user: RecruiterOrHR, db: DbSession, page: Page, job_id: uuid.UUID | None = None, status_filter: str | None = None):
    cid = _company_id(user)
    stmt = (select(Application).options(selectinload(Application.job), selectinload(Application.candidate))
            .join(Job, Job.id == Application.job_id).where(Job.company_id == cid, Application.status != ApplicationStatus.SAVED))
    if job_id:
        stmt = stmt.where(Application.job_id == job_id)
    if status_filter:
        stmt = stmt.where(Application.status == ApplicationStatus(status_filter))
    rows = db.scalars(stmt.order_by(Application.updated_at.desc()).limit(page.limit).offset(page.offset)).all()
    return {"items": [{**serializers.application(a), "candidate_name": a.candidate.full_name, "recruiter_notes": a.recruiter_notes} for a in rows],
            "pipeline": app_service.pipeline_counts(db, company_id=cid)}


@router.get("/applications/{application_id}/candidate")
def candidate_details(application_id: uuid.UUID, user: RecruiterOrHR, db: DbSession):
    app = db.get(Application, application_id)
    if app is None or not app_service.staff_can_access(db, user, app):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    cand = db.get(User, app.candidate_id)
    rv = db.get(ResumeVersion, app.resume_version_id) if app.resume_version_id else None
    parsed = effective_parsed(rv) if rv and rv.parsed else None
    if parsed:
        parsed = {k: v for k, v in parsed.items() if k not in ("email", "phone")}  # contact details via HR channels only
    interviews = db.scalars(select(Interview).options(selectinload(Interview.schedules)).where(Interview.application_id == app.id)).all()
    return {
        "application": serializers.application(app, with_job=False) | {"recruiter_notes": app.recruiter_notes},
        "candidate": {"id": str(cand.id), "full_name": cand.full_name},
        "resume": {"version_id": str(rv.id), "quality_score": rv.quality_score, "parsed": parsed} if rv else None,
        "interviews": [{"id": str(i.id), "round_name": i.round_name, "status": i.status, "rating": i.rating, "recommendation": i.recommendation, "assessment": i.assessment,
                        "schedules": [{"starts_at": s.starts_at.isoformat(), "duration_minutes": s.duration_minutes, "location_or_link": s.location_or_link} for s in i.schedules]}
                       for i in interviews],
    }


@router.get("/jobs/{job_id}/candidates")
def ranked_candidates(job_id: uuid.UUID, user: RecruiterOrHR, db: DbSession):
    """Agent 9 decision support: evidence-backed summaries, never automatic rejection."""
    job = db.get(Job, job_id)
    if job is None or job.company_id != _company_id(user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    return run_agent_workflow(db, user, "candidate_review", {"job_id": str(job_id)}, "agent_09_recruiter_hr_intelligence")


@router.post("/interviews", status_code=status.HTTP_201_CREATED)
def schedule_interview(body: ScheduleBody, user: RecruiterOrHR, request: Request, db: DbSession):
    app = db.get(Application, body.application_id)
    if app is None or not app_service.staff_can_access(db, user, app):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    if body.starts_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Interview must be scheduled in the future")
    if app.status not in (ApplicationStatus.SHORTLISTED, ApplicationStatus.UNDER_REVIEW, ApplicationStatus.INTERVIEW):
        raise HTTPException(status.HTTP_409_CONFLICT, "Shortlist the candidate before scheduling an interview")
    iv = Interview(application_id=app.id, round_name=body.round_name, interviewer_id=body.interviewer_id or user.id)
    db.add(iv)
    db.flush()
    db.add(InterviewSchedule(interview_id=iv.id, starts_at=body.starts_at, duration_minutes=body.duration_minutes, location_or_link=body.location_or_link, scheduled_by_id=user.id))
    if app.status != ApplicationStatus.INTERVIEW:
        app_service.transition(db, user, app, ApplicationStatus.INTERVIEW, f"Interview scheduled: {body.round_name}")
    job = db.get(Job, app.job_id)
    notify(db, app.candidate_id, "interview.scheduled", "Interview scheduled", f"{body.round_name} for {job.title} on {body.starts_at.strftime('%d %b %Y %H:%M %Z')}.", "/candidate/applications")
    record_event(db, "interview.scheduled", user_id=user.id, ip_address=client_ip(request), details={"interview_id": str(iv.id)})
    db.commit()
    return {"id": str(iv.id), "application_id": str(app.id), "round_name": iv.round_name, "status": iv.status, "starts_at": body.starts_at.isoformat()}


@router.get("/interviews")
def list_interviews(user: RecruiterOrHR, db: DbSession):
    cid = _company_id(user)
    rows = db.execute(select(Interview, Application, Job, User).join(Application, Application.id == Interview.application_id).join(Job, Job.id == Application.job_id)
                      .join(User, User.id == Application.candidate_id).where(Job.company_id == cid).order_by(Interview.created_at.desc()).limit(200)).all()
    out = []
    for iv, app, job, cand in rows:
        sch = db.scalars(select(InterviewSchedule).where(InterviewSchedule.interview_id == iv.id).order_by(InterviewSchedule.starts_at.desc())).first()
        out.append({"id": str(iv.id), "application_id": str(app.id), "candidate_name": cand.full_name, "job_title": job.title, "round_name": iv.round_name, "status": iv.status,
                    "rating": iv.rating, "recommendation": iv.recommendation, "starts_at": sch.starts_at.isoformat() if sch else None, "location_or_link": sch.location_or_link if sch else None})
    return out


@router.patch("/interviews/{interview_id}")
def assess_interview(interview_id: uuid.UUID, body: InterviewAssessment, user: RecruiterOrHR, db: DbSession):
    iv = db.get(Interview, interview_id)
    app = db.get(Application, iv.application_id) if iv else None
    if iv is None or not app_service.staff_can_access(db, user, app):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview not found")
    iv.status = body.status
    iv.rating, iv.assessment, iv.recommendation = body.rating, body.assessment, body.recommendation
    db.commit()
    return {"id": str(iv.id), "status": iv.status, "rating": iv.rating, "recommendation": iv.recommendation}


@router.get("/pipeline")
def pipeline(user: RecruiterOrHR, db: DbSession):
    cid = _company_id(user)
    jobs = db.execute(select(Job.status, func.count()).where(Job.company_id == cid).group_by(Job.status)).all()
    return {"applications": app_service.pipeline_counts(db, company_id=cid), "jobs": {s.value: n for s, n in jobs}}
