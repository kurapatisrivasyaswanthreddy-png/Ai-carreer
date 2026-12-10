"""Job listings: creation, skill linking, embeddings, duplicate detection, expiry, search and external import."""

from __future__ import annotations

import hashlib
import html
import logging
import re
import uuid
from datetime import UTC, date, datetime
from typing import Any

import httpx
from sqlalchemy import Select, and_, func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.ai.embeddings import embed_one
from app.ai.fairness import scan_text
from app.ai.skills import extract_skills
from app.models.job import Job, JobSkill, JobStatus, VerificationStatus
from app.models.resume import Skill
from app.models.user import Company
from app.services.skills import get_or_create_skill

log = logging.getLogger(__name__)


def content_hash(title: str, company: str, description: str, location: str | None) -> str:
    norm = " ".join(f"{title}|{company}|{location or ''}|{description[:2000]}".lower().split())
    return hashlib.sha256(norm.encode()).hexdigest()


def job_text(job: Job) -> str:
    skills = ", ".join(js.skill.name for js in job.skills) if job.skills else ""
    return f"{job.title}. {job.description[:3000]} Skills: {skills}"


def link_skills(db: Session, job: Job, required: list[str], preferred: list[str], critical: list[str]) -> list[str]:
    """Attach explicit skills; if none given, extract them from the description (all as required)."""
    unknown = []
    db.query(JobSkill).filter(JobSkill.job_id == job.id).delete()
    if not required and not preferred:
        required = list(extract_skills(job.description, "body").keys())
    seen = set()
    for names, importance in ((required, "required"), (preferred, "preferred")):
        for n in names:
            skill = get_or_create_skill(db, n)
            if skill is None:
                unknown.append(n)
                continue
            if skill.id in seen:
                continue
            seen.add(skill.id)
            db.add(JobSkill(job_id=job.id, skill_id=skill.id, importance=importance,
                            is_critical=n in critical or skill.name in critical))
    db.flush()
    db.refresh(job)
    return unknown


def find_duplicate(db: Session, digest: str, exclude: uuid.UUID | None = None) -> Job | None:
    q = select(Job).where(Job.content_hash == digest, Job.status != JobStatus.REMOVED)
    if exclude:
        q = q.where(Job.id != exclude)
    return db.scalar(q.limit(1))


def create_job(db: Session, data: dict[str, Any], posted_by: uuid.UUID | None, company: Company | None) -> tuple[Job, dict[str, Any]]:
    company_name = company.name if company else data["company_name"]
    digest = content_hash(data["title"], company_name, data["description"], data.get("location"))
    dup = find_duplicate(db, digest)
    fairness = scan_text(f"{data['title']}\n{data['description']}")
    job = Job(
        company_id=company.id if company else None, company_name=company_name, posted_by_id=posted_by,
        title=data["title"], description=data["description"], location=data.get("location"), is_remote=data.get("is_remote", False),
        employment_type=data.get("employment_type", "full_time"), category=data.get("category"),
        experience_min=data.get("experience_min") or 0, experience_max=data.get("experience_max"),
        salary_min=data.get("salary_min"), salary_max=data.get("salary_max"), salary_currency=data.get("salary_currency"),
        application_deadline=data.get("application_deadline"), application_url=data.get("application_url"),
        source=data.get("source", "platform"), source_url=data.get("source_url"), external_id=data.get("external_id"),
        content_hash=digest,
        verification_status=VerificationStatus.FLAGGED if fairness else (VerificationStatus.VERIFIED if company and company.is_verified else VerificationStatus.UNVERIFIED),
        status=JobStatus(data.get("status", "open")), published_at=datetime.now(UTC),
    )
    db.add(job)
    db.flush()
    unknown = link_skills(db, job, data.get("required_skills", []), data.get("preferred_skills", []), data.get("critical_skills", []))
    job.embedding = embed_one(job_text(job))
    return job, {"duplicate_of": str(dup.id) if dup else None, "fairness_findings": fairness, "unrecognised_skills": unknown}


def expire_jobs(db: Session) -> int:
    res = db.execute(update(Job).where(Job.status == JobStatus.OPEN, Job.application_deadline.is_not(None), Job.application_deadline < date.today()).values(status=JobStatus.EXPIRED))
    return res.rowcount or 0


def search_query(q: str | None = None, location: str | None = None, remote: bool | None = None, employment_type: str | None = None,
                 skill: str | None = None, min_salary: float | None = None, max_experience: float | None = None,
                 company_id: uuid.UUID | None = None, include_closed: bool = False) -> Select:
    stmt = select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill))
    if not include_closed:
        stmt = stmt.where(Job.status == JobStatus.OPEN, or_(Job.application_deadline.is_(None), Job.application_deadline >= date.today()))
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Job.title).like(like), func.lower(Job.description).like(like), func.lower(Job.company_name).like(like)))
    if location:
        stmt = stmt.where(func.lower(Job.location).like(f"%{location.lower()}%"))
    if remote is not None:
        stmt = stmt.where(Job.is_remote.is_(remote))
    if employment_type:
        stmt = stmt.where(Job.employment_type == employment_type)
    if min_salary is not None:
        stmt = stmt.where(Job.salary_max >= min_salary)
    if max_experience is not None:
        stmt = stmt.where(Job.experience_min <= max_experience)
    if company_id:
        stmt = stmt.where(Job.company_id == company_id)
    if skill:
        stmt = stmt.where(Job.id.in_(select(JobSkill.job_id).join(Skill).where(func.lower(Skill.name) == skill.lower())))
    return stmt


def requirements(job: Job):
    from app.ai.matching import JobRequirements

    req = [js.skill.name for js in job.skills if js.importance == "required"]
    pref = [js.skill.name for js in job.skills if js.importance == "preferred"]
    crit = [js.skill.name for js in job.skills if js.is_critical]
    return JobRequirements(required=req, preferred=pref, critical=crit, experience_min=job.experience_min or 0, experience_max=job.experience_max)


# ---------------- External sources ----------------

_TAG = re.compile(r"<[^>]+>")


def _strip_html(s: str) -> str:
    return " ".join(html.unescape(_TAG.sub(" ", s or "")).split())


def fetch_remotive(search: str | None, limit: int = 50, client: httpx.Client | None = None) -> list[dict[str, Any]]:
    """Remotive public API (https://remotive.com/api/remote-jobs). Listings link back to the source as its terms require."""
    params = {"limit": limit}
    if search:
        params["search"] = search
    own = client is None
    client = client or httpx.Client(timeout=20)
    try:
        resp = client.get("https://remotive.com/api/remote-jobs", params=params)
        resp.raise_for_status()
        items = resp.json().get("jobs", [])
    finally:
        if own:
            client.close()
    out = []
    for it in items[:limit]:
        out.append({
            "external_id": str(it.get("id")), "title": (it.get("title") or "")[:200], "company_name": (it.get("company_name") or "Unknown")[:200],
            "description": _strip_html(it.get("description", ""))[:20000] or "No description provided by source.",
            "location": (it.get("candidate_required_location") or "Remote")[:200], "is_remote": True,
            "employment_type": (it.get("job_type") or "full_time")[:32], "category": (it.get("category") or None),
            "application_url": it.get("url"), "source_url": it.get("url"), "source": "remotive",
            "salary_text": it.get("salary") or None, "published": it.get("publication_date"),
        })
    return out


def import_external(db: Session, source: str, search: str | None, limit: int = 50, client: httpx.Client | None = None) -> dict[str, Any]:
    if source != "remotive":
        raise ValueError(f"Unsupported source: {source}")
    fetched = fetch_remotive(search, limit, client)
    created, skipped_dup, skipped_existing = [], 0, 0
    for item in fetched:
        if db.scalar(select(Job.id).where(and_(Job.source == source, Job.external_id == item["external_id"]))):
            skipped_existing += 1
            continue
        digest = content_hash(item["title"], item["company_name"], item["description"], item["location"])
        if find_duplicate(db, digest):
            skipped_dup += 1
            continue
        if item["salary_text"]:
            item["description"] += f"\n\nSalary (as published by source): {item['salary_text']}"
        job, _meta = create_job(db, {**item, "required_skills": [], "preferred_skills": []}, None, None)
        created.append(str(job.id))
    db.commit()
    return {"source": source, "fetched": len(fetched), "created": len(created), "skipped_duplicates": skipped_dup, "skipped_existing": skipped_existing, "job_ids": created}
