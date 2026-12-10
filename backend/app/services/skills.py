"""Skill catalogue access and candidate skill aggregation."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import knowledge as kb
from app.models.resume import CandidateSkill, Skill


def get_or_create_skill(db: Session, name: str) -> Skill | None:
    canonical = kb.canonical(name)
    if canonical is None:
        return None
    norm = kb.normalize(canonical)
    skill = db.scalar(select(Skill).where(Skill.normalized_name == norm))
    if skill is None:
        info = kb.skill_index()[norm]
        skill = Skill(name=canonical, normalized_name=norm, category=info["category"], aliases=info["aliases"],
                      related=info["related"], learning_hours=info["hours"])
        db.add(skill)
        db.flush()
    return skill


def candidate_skill_names(db: Session, user_id: uuid.UUID) -> set[str]:
    rows = db.execute(select(Skill.name).join(CandidateSkill, CandidateSkill.skill_id == Skill.id).where(CandidateSkill.user_id == user_id))
    return {r[0] for r in rows}


def related_map() -> dict[str, list[str]]:
    return {v["name"]: v["related"] for v in kb.skill_index().values()}


def set_candidate_skills(db: Session, user_id: uuid.UUID, names: list[str], source: str) -> list[str]:
    """Upsert skills for a candidate; returns canonical names stored."""
    stored = []
    existing = {cs.skill_id: cs for cs in db.scalars(select(CandidateSkill).where(CandidateSkill.user_id == user_id))}
    for n in names:
        skill = get_or_create_skill(db, n)
        if skill is None:
            continue
        if skill.id not in existing:
            cs = CandidateSkill(user_id=user_id, skill_id=skill.id, source=source)
            db.add(cs)
            existing[skill.id] = cs
        stored.append(skill.name)
    return sorted(set(stored))
