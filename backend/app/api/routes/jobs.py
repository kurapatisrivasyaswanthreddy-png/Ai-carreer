import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.api import serializers
from app.api.deps import CandidateUser, CurrentUser, DbSession, Page, RecruiterOrHR
from app.api.workflow_helpers import run_agent_workflow
from app.models.job import Job, JobMatch, JobSkill, SavedJob
from app.models.user import Company
from app.schemas.api import JobCreate, MatchRequest
from app.services import jobs as svc

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("")
def list_jobs(db: DbSession, page: Page, user: CurrentUser, q: str | None = None, location: str | None = None, remote: bool | None = None,
              employment_type: str | None = None, skill: str | None = None, min_salary: float | None = None, max_experience: float | None = None):
    svc.expire_jobs(db)
    db.commit()
    stmt = svc.search_query(q, location, remote, employment_type, skill, min_salary, max_experience)
    total = db.scalar(select(func.count()).select_from(stmt.with_only_columns(Job.id).order_by(None).subquery()))
    rows = db.scalars(stmt.order_by(Job.published_at.desc().nullslast(), Job.created_at.desc()).limit(page.limit).offset(page.offset)).unique().all()
    saved = set()
    if user.role.value == "candidate":
        saved = set(db.scalars(select(SavedJob.job_id).where(SavedJob.user_id == user.id)))
    return {"total": total, "limit": page.limit, "offset": page.offset, "items": [{**serializers.job(j), "saved": j.id in saved} for j in rows]}


@router.get("/saved")
def saved_jobs(user: CandidateUser, db: DbSession):
    rows = db.scalars(select(SavedJob).options(selectinload(SavedJob.job).selectinload(Job.skills).selectinload(JobSkill.skill)).where(SavedJob.user_id == user.id).order_by(SavedJob.created_at.desc())).all()
    return [{**serializers.job(s.job), "saved": True, "saved_at": s.created_at.isoformat(), "note": s.note} for s in rows]


@router.get("/matches")
def stored_matches(user: CandidateUser, db: DbSession, limit: int = 20):
    rows = db.scalars(select(JobMatch).options(selectinload(JobMatch.job)).where(JobMatch.candidate_id == user.id).order_by(JobMatch.final_score.desc()).limit(limit)).all()
    return [{"job_id": str(m.job_id), "title": m.job.title, "company": m.job.company_name, "final_score": m.final_score, "semantic_similarity": m.semantic_similarity,
             "skill_coverage": m.skill_coverage, "experience_relevance": m.experience_relevance, "explanation": m.explanation, "updated_at": m.updated_at.isoformat()} for m in rows]


@router.get("/{job_id}")
def get_job(job_id: uuid.UUID, db: DbSession, user: CurrentUser):
    j = db.scalar(select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill)).where(Job.id == job_id))
    if j is None or (j.status.value in ("removed", "draft") and user.role.value == "candidate"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    out = serializers.job(j, full=True)
    if user.role.value == "candidate":
        m = db.scalar(select(JobMatch).where(JobMatch.candidate_id == user.id, JobMatch.job_id == j.id))
        out["match"] = {"final_score": m.final_score, "explanation": m.explanation} if m else None
        out["saved"] = db.scalar(select(SavedJob.id).where(SavedJob.user_id == user.id, SavedJob.job_id == j.id)) is not None
    return out


@router.post("", status_code=status.HTTP_201_CREATED)
def create_job(body: JobCreate, user: RecruiterOrHR, db: DbSession):
    company_id = user.staff_profile.company_id if user.staff_profile else None
    if company_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Create or join a company profile before posting jobs")
    company = db.get(Company, company_id)
    data = body.model_dump(mode="json")
    data["application_deadline"] = body.application_deadline
    job, meta = svc.create_job(db, data, user.id, company)
    db.commit()
    db.refresh(job)
    return {**serializers.job(job, full=True), **meta}


@router.post("/match")
def match(body: MatchRequest, user: CandidateUser, db: DbSession):
    params = {"limit": body.limit, **({"job_ids": [str(j) for j in body.job_ids]} if body.job_ids else {})}
    return run_agent_workflow(db, user, "job_matching", params, "agent_03_semantic_matching")


@router.post("/discover")
def discover(user: CandidateUser, db: DbSession, q: str | None = None, location: str | None = None, remote: bool | None = None, limit: int = 20):
    params = {"query": q, "location": location, "remote": remote, "limit": limit}
    return run_agent_workflow(db, user, "job_discovery", {k: v for k, v in params.items() if v is not None}, "agent_02_job_discovery")


@router.post("/{job_id}/save", status_code=status.HTTP_201_CREATED)
def save_job(job_id: uuid.UUID, user: CandidateUser, db: DbSession):
    if db.get(Job, job_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
    db.add(SavedJob(user_id=user.id, job_id=job_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    return {"saved": True}


@router.delete("/{job_id}/save")
def unsave_job(job_id: uuid.UUID, user: CandidateUser, db: DbSession):
    db.query(SavedJob).filter(SavedJob.user_id == user.id, SavedJob.job_id == job_id).delete()
    db.commit()
    return {"saved": False}
