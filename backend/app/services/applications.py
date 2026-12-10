"""Application lifecycle with an explicit state machine and audit history."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.application import TERMINAL_STATUSES, Application, ApplicationStatus as S, ApplicationStatusHistory
from app.models.job import Job, JobStatus
from app.models.user import User, UserRole
from app.services.notifications import notify
from app.services.resumes import latest_version_for_candidate

# Who may move an application from one status to another.
CANDIDATE_TRANSITIONS = {
    S.SAVED: {S.APPLIED, S.WITHDRAWN},
    S.APPLIED: {S.WITHDRAWN}, S.UNDER_REVIEW: {S.WITHDRAWN}, S.SHORTLISTED: {S.WITHDRAWN}, S.INTERVIEW: {S.WITHDRAWN},
}
STAFF_TRANSITIONS = {
    S.APPLIED: {S.UNDER_REVIEW, S.SHORTLISTED, S.REJECTED},
    S.UNDER_REVIEW: {S.SHORTLISTED, S.REJECTED, S.INTERVIEW},
    S.SHORTLISTED: {S.INTERVIEW, S.REJECTED, S.UNDER_REVIEW},
    S.INTERVIEW: {S.SHORTLISTED, S.REJECTED},
}
# OFFERED / OFFER_ACCEPTED / OFFER_DECLINED are set only by the offer workflow (Agent 21 + HR gates).
SYSTEM_ONLY = {S.OFFERED, S.OFFER_ACCEPTED, S.OFFER_DECLINED}


def _history(db: Session, app: Application, new: S, actor: uuid.UUID | None, note: str | None = None):
    db.add(ApplicationStatusHistory(application_id=app.id, from_status=app.status.value if app.status else None, to_status=new.value, changed_by_id=actor, note=note))
    app.status = new
    app.last_activity_at = datetime.now(UTC)


def apply(db: Session, candidate: User, job_id: uuid.UUID, cover_letter: str | None, save_only: bool = False) -> Application:
    job = db.get(Job, job_id)
    if job is None or job.status != JobStatus.OPEN:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found or not open")
    existing = db.scalar(select(Application).where(Application.candidate_id == candidate.id, Application.job_id == job_id))
    if existing:
        if existing.status == S.SAVED and not save_only:
            existing.cover_letter = cover_letter
            existing.applied_at = datetime.now(UTC)
            rv = latest_version_for_candidate(db, candidate.id)
            existing.resume_version_id = rv.id if rv else None
            _history(db, existing, S.APPLIED, candidate.id)
            return existing
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an application for this job")
    rv = latest_version_for_candidate(db, candidate.id)
    app = Application(candidate_id=candidate.id, job_id=job_id, resume_version_id=rv.id if rv else None, cover_letter=cover_letter,
                      status=S.SAVED if save_only else S.APPLIED, applied_at=None if save_only else datetime.now(UTC),
                      last_activity_at=datetime.now(UTC), follow_up_at=None if save_only else datetime.now(UTC) + timedelta(days=10))
    db.add(app)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an application for this job") from None
    db.add(ApplicationStatusHistory(application_id=app.id, from_status=None, to_status=app.status.value, changed_by_id=candidate.id))
    if not save_only and job.posted_by_id:
        notify(db, job.posted_by_id, "application.new", "New application", f"{candidate.full_name} applied for {job.title}.", f"/recruiter/applications/{app.id}")
    return app


def staff_can_access(db: Session, staff: User, app: Application) -> bool:
    if staff.role == UserRole.ADMIN:
        return True
    job = db.get(Job, app.job_id)
    company_id = staff.staff_profile.company_id if staff.staff_profile else None
    return job is not None and ((company_id is not None and job.company_id == company_id) or job.posted_by_id == staff.id)


def transition(db: Session, actor: User, app: Application, new: S, note: str | None = None) -> Application:
    if new in SYSTEM_ONLY:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Offer statuses are set only by the HR-authorised offer workflow")
    if app.status in TERMINAL_STATUSES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Application is already {app.status.value}")
    if actor.id == app.candidate_id:
        allowed = CANDIDATE_TRANSITIONS.get(app.status, set())
    elif actor.role in (UserRole.RECRUITER, UserRole.HR) and staff_can_access(db, actor, app):
        allowed = STAFF_TRANSITIONS.get(app.status, set())
    else:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    if new not in allowed:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Cannot change status from {app.status.value} to {new.value}")
    if new == S.REJECTED and actor.role not in (UserRole.RECRUITER, UserRole.HR):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only a human recruiter or HR user can reject an application")
    _history(db, app, new, actor.id, note)
    if actor.id != app.candidate_id:
        job = db.get(Job, app.job_id)
        notify(db, app.candidate_id, "application.status", "Application update", f"Your application for {job.title} is now {new.value.replace('_', ' ')}.", "/candidate/applications")
    return app


def reminders(db: Session, candidate_id: uuid.UUID) -> dict[str, Any]:
    now = datetime.now(UTC)
    apps = db.scalars(select(Application).where(Application.candidate_id == candidate_id)).all()
    due = [a for a in apps if a.follow_up_at and a.follow_up_at <= now and a.status not in TERMINAL_STATUSES]
    inactive = [a for a in apps if a.status not in TERMINAL_STATUSES and a.status != S.SAVED and a.last_activity_at and a.last_activity_at < now - timedelta(days=30)]
    return {"follow_ups_due": [str(a.id) for a in due], "inactive_30_days": [str(a.id) for a in inactive]}


def pipeline_counts(db: Session, candidate_id: uuid.UUID | None = None, company_id: uuid.UUID | None = None) -> dict[str, int]:
    stmt = select(Application.status, func.count()).group_by(Application.status)
    if candidate_id:
        stmt = stmt.where(Application.candidate_id == candidate_id)
    if company_id:
        stmt = stmt.join(Job, Job.id == Application.job_id).where(Job.company_id == company_id)
    counts = {s.value: 0 for s in S}
    for st, n in db.execute(stmt):
        counts[st.value] = n
    return counts
