"""Resume upload, analysis, correction and version comparison."""

from __future__ import annotations

import copy
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.ai import document
from app.ai.embeddings import embed_one, model_version
from app.ai.resume_parser import parse_resume
from app.ai.resume_scoring import score_resume
from app.core.config import get_settings
from app.models.resume import CandidateSkill, ExtractedSkill, Resume, ResumeVersion
from app.models.user import CandidateProfile
from app.services import storage
from app.services.skills import get_or_create_skill
from app.training.inference import section_classifier


def upload(db: Session, user_id: uuid.UUID, filename: str, data: bytes, title: str | None, resume_id: uuid.UUID | None) -> ResumeVersion:
    max_bytes = get_settings().max_upload_mb * 1024 * 1024
    if len(data) == 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The file is empty")
    if len(data) > max_bytes:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, f"Files must be at most {get_settings().max_upload_mb} MB")
    try:
        mime = document.sniff_type(data, filename)
        text = document.extract_text(data, mime)
    except document.UnsupportedDocument as exc:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, str(exc)) from None
    except Exception:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The document could not be read. Is it a valid PDF or DOCX?") from None
    if len(text.split()) < 20:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Too little text could be extracted. Scanned image PDFs are not supported.")

    if resume_id:
        resume = db.get(Resume, resume_id)
        if resume is None or resume.candidate_id != user_id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Resume not found")
    else:
        has_any = db.scalar(select(Resume.id).where(Resume.candidate_id == user_id).limit(1))
        resume = Resume(candidate_id=user_id, title=(title or filename)[:200], is_primary=has_any is None)
        db.add(resume)
        db.flush()

    suffix = ".pdf" if mime == document.PDF_MIME else ".docx"
    rel, sha = storage.save_bytes("resumes", data, suffix)
    resume.current_version += 1
    version = ResumeVersion(resume_id=resume.id, version=resume.current_version, original_filename=filename[:255], storage_path=rel,
                            mime_type=mime, size_bytes=len(data), sha256=sha, raw_text=text)
    db.add(version)
    db.flush()
    return version


def get_owned_version(db: Session, user_id: uuid.UUID, resume_id: uuid.UUID, version: int | None = None) -> ResumeVersion:
    resume = db.get(Resume, resume_id)
    if resume is None or resume.candidate_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Resume not found")
    v = version or resume.current_version
    rv = db.scalar(select(ResumeVersion).where(ResumeVersion.resume_id == resume_id, ResumeVersion.version == v))
    if rv is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Resume version not found")
    return rv


def latest_version_for_candidate(db: Session, user_id: uuid.UUID) -> ResumeVersion | None:
    resume = db.scalar(select(Resume).where(Resume.candidate_id == user_id).order_by(Resume.is_primary.desc(), Resume.updated_at.desc()).limit(1))
    if resume is None:
        return None
    return db.scalar(select(ResumeVersion).where(ResumeVersion.resume_id == resume.id, ResumeVersion.version == resume.current_version))


def effective_parsed(rv: ResumeVersion) -> dict[str, Any]:
    """Parsed data with the candidate's corrections applied on top."""
    parsed = copy.deepcopy(rv.parsed or {})
    for key, value in (rv.corrections or {}).items():
        if key == "skills" and isinstance(value, list):
            parsed["skills"] = [{"name": s, "category": "corrected", "evidence": "added or confirmed by candidate", "confidence": 1.0, "sections": ["candidate"]}
                                if isinstance(s, str) else s for s in value]
        else:
            parsed[key] = value
    return parsed


def analyze(db: Session, rv: ResumeVersion) -> dict[str, Any]:
    parsed = parse_resume(rv.raw_text or "", classifier=section_classifier(db))
    rv.parsed = parsed
    effective = effective_parsed(rv)
    scoring = score_resume(effective)
    profile_text = _profile_text(effective, rv.raw_text or "")
    rv.embedding = embed_one(profile_text)
    rv.analysis = {**scoring, "embedding_model": model_version(), "analyzed_at": datetime.now(UTC).isoformat()}
    rv.quality_score = scoring["score"]
    rv.status = "analyzed"

    db.execute(delete(ExtractedSkill).where(ExtractedSkill.resume_version_id == rv.id))
    for s in effective.get("skills", []):
        skill = get_or_create_skill(db, s["name"])
        if skill:
            db.add(ExtractedSkill(resume_version_id=rv.id, skill_id=skill.id, evidence=s.get("evidence", "")[:1000],
                                  section=(s.get("sections") or [None])[0], confidence=s.get("confidence", 0.7)))
    db.flush()
    sync_candidate_skills(db, rv)

    # Keep profile basics in sync where the candidate has not set them.
    candidate_id = db.scalar(select(Resume.candidate_id).where(Resume.id == rv.resume_id))
    profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == candidate_id))
    if profile:
        if effective.get("experience_months") is not None:
            profile.years_experience = round(effective["experience_months"] / 12, 1)
        if not profile.phone and effective.get("phone"):
            profile.phone = effective["phone"]
        if effective.get("highest_education"):
            profile.education_level = effective["highest_education"]
    return {"parsed": effective, "analysis": rv.analysis}


def sync_candidate_skills(db: Session, rv: ResumeVersion) -> None:
    candidate_id = db.scalar(select(Resume.candidate_id).where(Resume.id == rv.resume_id))
    db.execute(delete(CandidateSkill).where(CandidateSkill.user_id == candidate_id, CandidateSkill.source == "resume"))
    db.flush()
    held = {cs.skill_id for cs in db.scalars(select(CandidateSkill).where(CandidateSkill.user_id == candidate_id))}
    for es in db.scalars(select(ExtractedSkill).where(ExtractedSkill.resume_version_id == rv.id)):
        if es.skill_id not in held:
            db.add(CandidateSkill(user_id=candidate_id, skill_id=es.skill_id, source="resume"))
            held.add(es.skill_id)


def _profile_text(parsed: dict[str, Any], raw: str) -> str:
    parts = [parsed.get("summary") or "", "Skills: " + ", ".join(s["name"] for s in parsed.get("skills", []))]
    parts += [e["title_line"] + ". " + " ".join(e["bullets"][:4]) for e in parsed.get("experience", [])[:4]]
    parts += parsed.get("projects", [])[:3]
    text = "\n".join(p for p in parts if p)
    return text if len(text.split()) > 20 else raw[:4000]


ALLOWED_CORRECTIONS = {"name", "email", "phone", "summary", "skills", "experience_months", "highest_education", "certifications", "achievements", "links"}


def apply_corrections(db: Session, rv: ResumeVersion, corrections: dict[str, Any]) -> dict[str, Any]:
    bad = set(corrections) - ALLOWED_CORRECTIONS
    if bad:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Fields cannot be corrected: {', '.join(sorted(bad))}")
    merged = {**(rv.corrections or {}), **corrections}
    rv.corrections = merged
    return analyze(db, rv)


def compare_versions(a: ResumeVersion, b: ResumeVersion) -> dict[str, Any]:
    pa, pb = effective_parsed(a), effective_parsed(b)
    sa, sb = {s["name"] for s in pa.get("skills", [])}, {s["name"] for s in pb.get("skills", [])}
    return {
        "from_version": a.version, "to_version": b.version,
        "score_change": round((b.quality_score or 0) - (a.quality_score or 0), 1),
        "scores": {"from": a.quality_score, "to": b.quality_score},
        "skills_added": sorted(sb - sa), "skills_removed": sorted(sa - sb),
        "sections_added": sorted(set(pb.get("sections_found", [])) - set(pa.get("sections_found", []))),
        "sections_removed": sorted(set(pa.get("sections_found", [])) - set(pb.get("sections_found", []))),
        "word_count": {"from": pa.get("stats", {}).get("word_count"), "to": pb.get("stats", {}).get("word_count")},
    }


def set_primary(db: Session, user_id: uuid.UUID, resume_id: uuid.UUID) -> None:
    db.execute(update(Resume).where(Resume.candidate_id == user_id).values(is_primary=False))
    db.execute(update(Resume).where(Resume.candidate_id == user_id, Resume.id == resume_id).values(is_primary=True))
