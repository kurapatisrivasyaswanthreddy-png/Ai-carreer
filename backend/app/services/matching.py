"""Persisted job matching for a candidate."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.ai.embeddings import embed_one, model_version
from app.ai.matching import compute_match
from app.models.job import Job, JobMatch, JobSkill
from app.models.user import CandidateProfile
from app.services import jobs as job_service
from app.services.resumes import latest_version_for_candidate
from app.services.skills import candidate_skill_names, related_map


class MissingResume(Exception):
    pass


def match_candidate(db: Session, candidate_id: uuid.UUID, job_ids: list[uuid.UUID] | None = None, limit: int = 20) -> list[dict[str, Any]]:
    rv = latest_version_for_candidate(db, candidate_id)
    if rv is None or rv.embedding is None:
        raise MissingResume("Upload and analyse a resume first")
    skills = candidate_skill_names(db, candidate_id)
    profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == candidate_id))
    years = profile.years_experience if profile else None
    rel = related_map()

    stmt = job_service.search_query() if not job_ids else select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill)).where(Job.id.in_(job_ids))
    jobs = db.scalars(stmt).unique().all()
    results = []
    for job in jobs:
        if job.embedding is None:
            job.embedding = embed_one(job_service.job_text(job))
        m = compute_match(rv.embedding, job.embedding, skills, job_service.requirements(job), years, rel)
        existing = db.scalar(select(JobMatch).where(JobMatch.candidate_id == candidate_id, JobMatch.job_id == job.id))
        if existing is None:
            existing = JobMatch(candidate_id=candidate_id, job_id=job.id)
            db.add(existing)
        existing.resume_version_id = rv.id
        existing.semantic_similarity = m["semantic_similarity"]
        existing.skill_coverage = m["skill_coverage"]
        existing.experience_relevance = m["experience_relevance"]
        existing.final_score = m["final_score"]
        existing.explanation = m["explanation"]
        existing.model_version = model_version()
        results.append({"job_id": str(job.id), "title": job.title, "company": job.company_name, "location": job.location, **m})
    db.flush()
    results.sort(key=lambda r: -r["final_score"])
    for i, r in enumerate(results, 1):
        r["rank"] = i
    return results[:limit]
