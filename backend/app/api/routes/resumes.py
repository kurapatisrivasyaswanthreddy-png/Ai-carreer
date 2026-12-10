import uuid

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select

from app.api.deps import CandidateUser, DbSession
from app.api.workflow_helpers import run_agent_workflow
from app.core.config import get_settings
from app.models.resume import Resume, ResumeVersion
from app.schemas.api import ResumeCorrections
from app.services import resumes as svc

router = APIRouter(prefix="/resumes", tags=["resumes"])
AGENT = "agent_01_resume_intelligence"


def _version(v: ResumeVersion) -> dict:
    return {"id": str(v.id), "version": v.version, "original_filename": v.original_filename, "size_bytes": v.size_bytes, "status": v.status,
            "quality_score": v.quality_score, "created_at": v.created_at.isoformat()}


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload(user: CandidateUser, db: DbSession, file: UploadFile = File(...), title: str | None = Form(None), resume_id: uuid.UUID | None = Form(None), analyze: bool = Form(True)):
    limit = get_settings().max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    rv = svc.upload(db, user.id, file.filename or "resume", data, title, resume_id)
    db.commit()
    out = {"resume_id": str(rv.resume_id), "version": _version(rv)}
    if analyze:
        out["analysis"] = run_agent_workflow(db, user, "resume_analysis", {"resume_version_id": str(rv.id)}, AGENT)
    return out


@router.get("")
def list_resumes(user: CandidateUser, db: DbSession):
    resumes = db.scalars(select(Resume).where(Resume.candidate_id == user.id).order_by(Resume.created_at.desc())).all()
    return [{"id": str(r.id), "title": r.title, "is_primary": r.is_primary, "current_version": r.current_version, "created_at": r.created_at.isoformat(),
             "versions": [_version(v) for v in r.versions]} for r in resumes]


@router.post("/{resume_id}/analyze")
def analyze(resume_id: uuid.UUID, user: CandidateUser, db: DbSession, version: int | None = None):
    rv = svc.get_owned_version(db, user.id, resume_id, version)
    return run_agent_workflow(db, user, "resume_analysis", {"resume_version_id": str(rv.id)}, AGENT)


@router.get("/{resume_id}/analysis")
def get_analysis(resume_id: uuid.UUID, user: CandidateUser, db: DbSession, version: int | None = None):
    rv = svc.get_owned_version(db, user.id, resume_id, version)
    if rv.analysis is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This resume version has not been analysed yet")
    return {"resume_id": str(resume_id), "version": _version(rv), "parsed": svc.effective_parsed(rv), "analysis": rv.analysis, "corrections": rv.corrections or {}}


@router.patch("/{resume_id}/corrections")
def correct(resume_id: uuid.UUID, body: ResumeCorrections, user: CandidateUser, db: DbSession, version: int | None = None):
    rv = svc.get_owned_version(db, user.id, resume_id, version)
    if rv.parsed is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Analyse the resume before correcting it")
    res = svc.apply_corrections(db, rv, body.model_dump(exclude_unset=True, mode="json"))
    db.commit()
    return {"parsed": res["parsed"], "analysis": res["analysis"]}


@router.get("/{resume_id}/compare")
def compare(resume_id: uuid.UUID, from_version: int, to_version: int, user: CandidateUser, db: DbSession):
    a = svc.get_owned_version(db, user.id, resume_id, from_version)
    b = svc.get_owned_version(db, user.id, resume_id, to_version)
    if a.parsed is None or b.parsed is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Both versions must be analysed")
    return svc.compare_versions(a, b)


@router.post("/{resume_id}/primary")
def make_primary(resume_id: uuid.UUID, user: CandidateUser, db: DbSession):
    svc.get_owned_version(db, user.id, resume_id)
    svc.set_primary(db, user.id, resume_id)
    db.commit()
    return {"message": "Primary resume updated"}


@router.delete("/{resume_id}")
def delete_resume(resume_id: uuid.UUID, user: CandidateUser, db: DbSession):
    from app.services import storage

    resume = db.get(Resume, resume_id)
    if resume is None or resume.candidate_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Resume not found")
    paths = [v.storage_path for v in resume.versions]
    db.delete(resume)
    db.commit()
    for p in paths:
        storage.delete(p)
    return {"message": "Resume deleted"}
