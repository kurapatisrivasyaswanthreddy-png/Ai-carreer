"""Platform administration and dashboards (all metrics are live database aggregates)."""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.api import serializers
from app.api.deps import AdminUser, CurrentUser, DbSession, Page, client_ip
from app.core.security import hash_password
from app.models.agent import AgentWorkflow
from app.models.application import Application
from app.models.audit_log import AuditLog
from app.models.interview import InterviewSession
from app.models.job import Job, JobMatch, JobSkill, JobStatus, VerificationStatus
from app.models.recruitment import EmailNotification, Offer
from app.models.resume import Resume, ResumeVersion
from app.models.user import Company, RecruiterProfile, User, UserRole
from app.schemas.api import JobImport, JobModeration, UserAdminUpdate
from app.schemas.auth import StaffCreateRequest, UserRead
from app.services import applications as app_service
from app.services import career as career_service
from app.services.audit import record_event
from app.services.skills import candidate_skill_names

router = APIRouter(tags=["admin", "dashboard"])


@router.get("/admin/users")
def users(_admin: AdminUser, db: DbSession, page: Page, role: str | None = None, q: str | None = None):
    stmt = select(User).options(selectinload(User.staff_profile))
    if role:
        stmt = stmt.where(User.role == UserRole(role))
    if q:
        stmt = stmt.where(func.lower(User.email).like(f"%{q.lower()}%") | func.lower(User.full_name).like(f"%{q.lower()}%"))
    total = db.scalar(select(func.count()).select_from(stmt.with_only_columns(User.id).subquery()))
    rows = db.scalars(stmt.order_by(User.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return {"total": total, "items": [UserRead.model_validate(u).model_dump(mode="json") | {"company_id": str(u.staff_profile.company_id) if u.staff_profile and u.staff_profile.company_id else None} for u in rows]}


@router.post("/admin/users", status_code=status.HTTP_201_CREATED)
def create_staff(body: StaffCreateRequest, admin: AdminUser, request: Request, db: DbSession):
    if body.role in ("hr", "recruiter") and body.company_id is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "HR and recruiter accounts must belong to a company")
    if body.company_id and db.get(Company, body.company_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
    user = User(email=body.email, full_name=body.full_name, role=UserRole(body.role), hashed_password=hash_password(body.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists") from None
    if body.role in ("hr", "recruiter"):
        db.add(RecruiterProfile(user_id=user.id, company_id=body.company_id))
    record_event(db, "admin.user_created", user_id=admin.id, ip_address=client_ip(request), details={"new_user_id": str(user.id), "role": body.role})
    db.commit()
    return UserRead.model_validate(user)


@router.patch("/admin/users/{user_id}")
def update_user(user_id: uuid.UUID, body: UserAdminUpdate, admin: AdminUser, request: Request, db: DbSession):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == admin.id and body.is_active is False:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot deactivate yourself")
    if body.is_active is not None:
        user.is_active = body.is_active
        user.token_version += 1
    if body.company_id is not None:
        if user.role not in (UserRole.HR, UserRole.RECRUITER):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Only staff users belong to companies")
        prof = user.staff_profile or RecruiterProfile(user_id=user.id)
        prof.company_id = body.company_id
        db.add(prof)
    record_event(db, "admin.user_updated", user_id=admin.id, ip_address=client_ip(request), details={"target": str(user.id), **body.model_dump(mode="json", exclude_unset=True)})
    db.commit()
    return UserRead.model_validate(user)


@router.get("/admin/companies")
def companies(_admin: AdminUser, db: DbSession):
    return [{"id": str(c.id), "name": c.name, "is_verified": c.is_verified, "industry": c.industry, "location": c.location, "created_at": c.created_at.isoformat()}
            for c in db.scalars(select(Company).order_by(Company.name))]


@router.post("/admin/companies/{company_id}/verify")
def verify_company(company_id: uuid.UUID, admin: AdminUser, request: Request, db: DbSession):
    c = db.get(Company, company_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
    c.is_verified = True
    for j in db.scalars(select(Job).where(Job.company_id == c.id, Job.verification_status == VerificationStatus.UNVERIFIED)):
        j.verification_status = VerificationStatus.VERIFIED
    record_event(db, "admin.company_verified", user_id=admin.id, ip_address=client_ip(request), details={"company_id": str(c.id)})
    db.commit()
    return {"id": str(c.id), "is_verified": True}


@router.get("/admin/jobs")
def moderation_queue(_admin: AdminUser, db: DbSession, page: Page, verification: str | None = None):
    stmt = select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill))
    if verification:
        stmt = stmt.where(Job.verification_status == VerificationStatus(verification))
    rows = db.scalars(stmt.order_by(Job.created_at.desc()).limit(page.limit).offset(page.offset)).unique().all()
    from app.ai.fairness import scan_text

    return [{**serializers.job(j), "fairness_findings": scan_text(f"{j.title}\n{j.description}")} for j in rows]


@router.post("/admin/jobs/{job_id}/moderate")
def moderate(job_id: uuid.UUID, body: JobModeration, admin: AdminUser, request: Request, db: DbSession):
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    if body.action == "verify":
        job.verification_status = VerificationStatus.VERIFIED
    elif body.action == "flag":
        job.verification_status = VerificationStatus.FLAGGED
    elif body.action == "remove":
        job.status = JobStatus.REMOVED
    elif body.action == "restore":
        job.status = JobStatus.OPEN
    record_event(db, "admin.job_moderated", user_id=admin.id, ip_address=client_ip(request), details={"job_id": str(job.id), "action": body.action, "reason": body.reason})
    db.commit()
    return {"id": str(job.id), "status": job.status.value, "verification_status": job.verification_status.value}


@router.post("/admin/jobs/import")
def import_jobs(body: JobImport, admin: AdminUser, db: DbSession):
    from app.services.jobs import import_external

    try:
        rep = import_external(db, body.source, body.search, body.limit)
    except Exception as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Import from {body.source} failed: {type(exc).__name__}") from None
    record_event(db, "admin.jobs_imported", user_id=admin.id, details={k: v for k, v in rep.items() if k != "job_ids"})
    db.commit()
    return rep


@router.get("/admin/security-logs")
def security_logs(_admin: AdminUser, db: DbSession, page: Page, action: str | None = None):
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action.like(f"{action}%"))
    rows = db.scalars(stmt.order_by(AuditLog.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{"id": str(a.id), "user_id": str(a.user_id) if a.user_id else None, "action": a.action, "ip_address": a.ip_address, "details": a.details, "at": a.created_at.isoformat()} for a in rows]


@router.get("/dashboard/analytics")
def dashboard(user: CurrentUser, db: DbSession):
    """Role-specific dashboard. Every number is a live aggregate of stored records."""
    if user.role == UserRole.CANDIDATE:
        rv_rows = db.execute(select(ResumeVersion.version, ResumeVersion.quality_score, ResumeVersion.created_at).join(Resume)
                             .where(Resume.candidate_id == user.id, ResumeVersion.quality_score.is_not(None)).order_by(ResumeVersion.created_at)).all()
        top = db.execute(select(JobMatch.final_score, Job.title, Job.company_name, Job.id).join(Job).where(JobMatch.candidate_id == user.id).order_by(JobMatch.final_score.desc()).limit(5)).all()
        sessions = db.execute(select(InterviewSession.created_at, InterviewSession.overall_score).where(InterviewSession.user_id == user.id, InterviewSession.overall_score.is_not(None))
                              .order_by(InterviewSession.created_at)).all()
        from app.models.career import CareerRecommendation
        from app.models.learning import LearningRoadmap

        recs = db.scalars(select(CareerRecommendation).where(CareerRecommendation.user_id == user.id).order_by(CareerRecommendation.fit_score.desc()).limit(3)).all()
        rm = db.scalar(select(LearningRoadmap).where(LearningRoadmap.user_id == user.id, LearningRoadmap.status == "active").order_by(LearningRoadmap.created_at.desc()).limit(1))
        return {
            "role": "candidate",
            "readiness": career_service.readiness(db, user.id),
            "resume_scores": [{"version": v, "score": s, "at": t.isoformat()} for v, s, t in rv_rows],
            "top_matches": [{"score": s, "title": t, "company": c, "job_id": str(i)} for s, t, c, i in top],
            "skill_count": len(candidate_skill_names(db, user.id)),
            "career_recommendations": [{"career_path": r.career_path, "fit_score": r.fit_score} for r in recs],
            "learning": career_service.roadmap_progress(db, rm.id) | {"target_role": rm.target_role} if rm else None,
            "interview_scores": [{"at": t.isoformat(), "score": s} for t, s in sessions],
            "applications": app_service.pipeline_counts(db, candidate_id=user.id),
        }
    if user.role in (UserRole.RECRUITER, UserRole.HR):
        cid = user.staff_profile.company_id if user.staff_profile else None
        if cid is None:
            return {"role": user.role.value, "company": None}
        since = datetime.now(UTC) - timedelta(days=30)
        apps_30 = db.scalar(select(func.count(Application.id)).join(Job, Job.id == Application.job_id).where(Job.company_id == cid, Application.applied_at >= since))
        jobs = dict(db.execute(select(Job.status, func.count()).where(Job.company_id == cid).group_by(Job.status)).all())
        per_job = db.execute(select(Job.title, func.count(Application.id)).join(Application, Application.job_id == Job.id, isouter=True).where(Job.company_id == cid)
                             .group_by(Job.id, Job.title).order_by(func.count(Application.id).desc()).limit(8)).all()
        offers = dict(db.execute(select(Offer.status, func.count()).join(Application, Application.id == Offer.application_id).join(Job, Job.id == Application.job_id)
                                 .where(Job.company_id == cid).group_by(Offer.status)).all())
        return {"role": user.role.value, "pipeline": app_service.pipeline_counts(db, company_id=cid), "jobs": {k.value: v for k, v in jobs.items()},
                "applications_last_30_days": apps_30, "applications_per_job": [{"title": t, "count": n} for t, n in per_job], "offers": {k.value: v for k, v in offers.items()}}
    # admin
    roles = dict(db.execute(select(User.role, func.count()).group_by(User.role)).all())
    since = datetime.now(UTC) - timedelta(days=30)
    signups = db.execute(select(func.date_trunc("day", User.created_at).label("d"), func.count()).where(User.created_at >= since).group_by("d").order_by("d")).all()
    return {
        "role": "admin",
        "users_by_role": {k.value: v for k, v in roles.items()},
        "jobs": {k.value: v for k, v in db.execute(select(Job.status, func.count()).group_by(Job.status)).all()},
        "jobs_by_verification": {k.value: v for k, v in db.execute(select(Job.verification_status, func.count()).group_by(Job.verification_status)).all()},
        "applications": app_service.pipeline_counts(db),
        "resumes_analyzed": db.scalar(select(func.count(ResumeVersion.id)).where(ResumeVersion.status == "analyzed")),
        "workflows": dict(db.execute(select(AgentWorkflow.status, func.count()).group_by(AgentWorkflow.status)).all()),
        "emails": dict(db.execute(select(EmailNotification.status, func.count()).group_by(EmailNotification.status)).all()),
        "signups_last_30_days": [{"date": d.date().isoformat(), "count": n} for d, n in signups],
    }
