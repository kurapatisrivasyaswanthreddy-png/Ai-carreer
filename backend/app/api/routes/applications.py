import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.api import serializers
from app.api.deps import CandidateUser, CurrentUser, DbSession, Page
from app.api.workflow_helpers import run_agent_workflow
from app.models.application import Application, ApplicationStatus, ApplicationStatusHistory
from app.models.user import UserRole
from app.schemas.api import ApplicationCreate, ApplicationUpdate
from app.services import applications as svc

router = APIRouter(prefix="/applications", tags=["applications"])


@router.post("", status_code=status.HTTP_201_CREATED)
def create(body: ApplicationCreate, user: CandidateUser, db: DbSession):
    app = svc.apply(db, user, body.job_id, body.cover_letter, body.save_only)
    db.commit()
    db.refresh(app)
    return serializers.application(app)


@router.get("")
def list_mine(user: CandidateUser, db: DbSession, page: Page, status_filter: str | None = None):
    stmt = select(Application).options(selectinload(Application.job)).where(Application.candidate_id == user.id)
    if status_filter:
        stmt = stmt.where(Application.status == ApplicationStatus(status_filter))
    rows = db.scalars(stmt.order_by(Application.updated_at.desc()).limit(page.limit).offset(page.offset)).all()
    return {"items": [serializers.application(a) for a in rows], "pipeline": svc.pipeline_counts(db, candidate_id=user.id), "reminders": svc.reminders(db, user.id)}


@router.get("/insights")
def insights(user: CandidateUser, db: DbSession):
    return run_agent_workflow(db, user, "application_insights", {}, "agent_08_application_tracking")


@router.get("/{application_id}")
def get_one(application_id: uuid.UUID, user: CurrentUser, db: DbSession):
    app = db.scalar(select(Application).options(selectinload(Application.job)).where(Application.id == application_id))
    if app is None or (app.candidate_id != user.id and not (user.role in (UserRole.RECRUITER, UserRole.HR, UserRole.ADMIN) and svc.staff_can_access(db, user, app))):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    history = db.scalars(select(ApplicationStatusHistory).where(ApplicationStatusHistory.application_id == app.id).order_by(ApplicationStatusHistory.created_at)).all()
    out = serializers.application(app)
    if user.id != app.candidate_id:
        out["recruiter_notes"] = app.recruiter_notes
        out.pop("candidate_notes", None)
    out["history"] = [{"from": h.from_status, "to": h.to_status, "at": h.created_at.isoformat(), "note": h.note} for h in history]
    return out


@router.patch("/{application_id}")
def update(application_id: uuid.UUID, body: ApplicationUpdate, user: CurrentUser, db: DbSession):
    app = db.scalar(select(Application).options(selectinload(Application.job)).where(Application.id == application_id))
    if app is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    is_owner = app.candidate_id == user.id
    is_staff = user.role in (UserRole.RECRUITER, UserRole.HR) and svc.staff_can_access(db, user, app)
    if not (is_owner or is_staff):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Application not found")
    if body.status:
        svc.transition(db, user, app, ApplicationStatus(body.status), body.note)
    if body.candidate_notes is not None and is_owner:
        app.candidate_notes = body.candidate_notes
    if body.recruiter_notes is not None and is_staff:
        app.recruiter_notes = body.recruiter_notes
    if body.follow_up_at is not None and is_owner:
        app.follow_up_at = body.follow_up_at
    db.commit()
    db.refresh(app)
    return serializers.application(app)
