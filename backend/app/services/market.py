"""Market, salary and certification intelligence computed from stored job listings and knowledge files only."""

from __future__ import annotations

from collections import Counter
from datetime import UTC, datetime, timedelta
from statistics import median
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai import knowledge as kb
from app.models.job import Job, JobSkill, JobStatus
from app.models.resume import Skill

MIN_SALARY_SAMPLE = 3
LOW_CONFIDENCE_BELOW = 10


def skill_demand(db: Session, days: int = 90, limit: int = 20) -> dict[str, Any]:
    since = datetime.now(UTC) - timedelta(days=days)
    total = db.scalar(select(func.count(Job.id)).where(Job.created_at >= since, Job.status != JobStatus.REMOVED)) or 0
    rows = db.execute(
        select(Skill.name, Skill.category, func.count(JobSkill.id))
        .join(JobSkill, JobSkill.skill_id == Skill.id).join(Job, Job.id == JobSkill.job_id)
        .where(Job.created_at >= since, Job.status != JobStatus.REMOVED)
        .group_by(Skill.name, Skill.category).order_by(func.count(JobSkill.id).desc()).limit(limit)
    ).all()
    # Emerging: skills whose share in the last third of the window exceeds their share before it.
    split = datetime.now(UTC) - timedelta(days=days // 3)
    recent = dict(db.execute(select(Skill.name, func.count()).join(JobSkill).join(Job).where(Job.created_at >= split).group_by(Skill.name)).all())
    older = dict(db.execute(select(Skill.name, func.count()).join(JobSkill).join(Job).where(Job.created_at >= since, Job.created_at < split).group_by(Skill.name)).all())
    n_recent = db.scalar(select(func.count(Job.id)).where(Job.created_at >= split)) or 0
    n_older = (total - n_recent) or 0
    emerging = []
    if n_recent >= 5 and n_older >= 5:
        for name, c in recent.items():
            r_share, o_share = c / n_recent, older.get(name, 0) / n_older
            if r_share >= 0.1 and r_share > 1.5 * o_share:
                emerging.append({"skill": name, "recent_share": round(r_share, 3), "previous_share": round(o_share, 3)})
    roles = Counter(t for (t,) in db.execute(select(Job.title).where(Job.created_at >= since)).all())
    return {
        "window_days": days, "jobs_analyzed": total,
        "top_skills": [{"skill": n, "category": c, "job_count": k, "share": round(k / total, 3) if total else 0} for n, c, k in rows],
        "emerging_skills": sorted(emerging, key=lambda e: -e["recent_share"])[:10],
        "top_titles": [{"title": t, "count": c} for t, c in roles.most_common(10)],
        "source": "job listings stored on this platform",
    }


def salary_benchmark(db: Session, role: str | None = None, location: str | None = None, min_exp: float | None = None, max_exp: float | None = None) -> dict[str, Any]:
    stmt = select(Job.salary_min, Job.salary_max, Job.salary_currency).where(Job.salary_min.is_not(None) | Job.salary_max.is_not(None), Job.status != JobStatus.REMOVED)
    if role:
        stmt = stmt.where(func.lower(Job.title).like(f"%{role.lower()}%"))
    if location:
        stmt = stmt.where(func.lower(Job.location).like(f"%{location.lower()}%"))
    if min_exp is not None:
        stmt = stmt.where(Job.experience_min >= min_exp)
    if max_exp is not None:
        stmt = stmt.where(Job.experience_min <= max_exp)
    by_currency: dict[str, list[float]] = {}
    for lo, hi, cur in db.execute(stmt):
        mid = (lo + hi) / 2 if lo and hi else (lo or hi)
        by_currency.setdefault(cur or "unknown", []).append(float(mid))
    results = []
    for cur, values in by_currency.items():
        values.sort()
        n = len(values)
        if n < MIN_SALARY_SAMPLE:
            results.append({"currency": cur, "sample_size": n, "estimate": None, "reason": f"fewer than {MIN_SALARY_SAMPLE} listings"})
            continue
        q = lambda p: values[min(n - 1, int(round(p * (n - 1))))]
        results.append({"currency": cur, "sample_size": n, "median": round(median(values)), "p25": round(q(0.25)), "p75": round(q(0.75)),
                        "min": round(values[0]), "max": round(values[-1]), "confidence": "low" if n < LOW_CONFIDENCE_BELOW else "moderate"})
    return {"filters": {"role": role, "location": location, "min_experience": min_exp, "max_experience": max_exp}, "results": results,
            "method": "midpoint of published ranges; median and quartiles; currencies never mixed",
            "disclaimer": "Based only on salary ranges published in listings on this platform. Not actual pay data."}


def certifications_for(skills: list[str], career_path: str | None = None, held: list[str] | None = None) -> list[dict[str, Any]]:
    want = {s.lower() for s in skills}
    held_l = {h.lower() for h in (held or [])}
    out = []
    for name, provider, url, cert_skills, level, exp, paths in kb.certifications():
        overlap = [s for s in cert_skills if s.lower() in want]
        path_match = bool(career_path and career_path in paths)
        if not overlap and not path_match:
            continue
        out.append({"name": name, "provider": provider, "official_url": url, "skills": cert_skills, "level": level, "recommended_experience": exp,
                    "career_paths": paths, "matching_skills": overlap, "already_held": any(name.lower() in h or h in name.lower() for h in held_l),
                    "relevance": len(overlap) + (2 if path_match else 0)})
    level_order = {"foundational": 0, "associate": 1, "professional": 2}
    out.sort(key=lambda c: (c["already_held"], -c["relevance"], level_order.get(c["level"], 3)))
    return out
