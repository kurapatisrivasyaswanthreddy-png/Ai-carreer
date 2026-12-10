"""Career recommendations, skill-gap targets, roadmaps and the career readiness score."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.ai import knowledge as kb
from app.ai.career import MODEL_VERSION, recommend_careers
from app.ai.roadmap import build_roadmap
from app.ai.skill_gap import analyze_gap
from app.models.career import CareerRecommendation
from app.models.interview import InterviewSession
from app.models.job import Job, JobMatch, JobSkill
from app.models.learning import LearningResource, LearningRoadmap, RoadmapModule, RoadmapTask
from app.models.user import CandidateProfile
from app.services.resumes import effective_parsed, latest_version_for_candidate
from app.services.skills import candidate_skill_names, get_or_create_skill


def gap_for_target(db: Session, user_id: uuid.UUID, job_id: uuid.UUID | None = None, career_path: str | None = None) -> dict[str, Any]:
    skills = candidate_skill_names(db, user_id)
    if job_id:
        job = db.scalar(select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill)).where(Job.id == job_id))
        if job is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
        req = [js.skill.name for js in job.skills if js.importance == "required"]
        pref = [js.skill.name for js in job.skills if js.importance == "preferred"]
        crit = [js.skill.name for js in job.skills if js.is_critical]
        target = {"type": "job", "id": str(job.id), "name": f"{job.title} at {job.company_name}"}
    else:
        path = next((p for p in kb.career_paths() if career_path and p["name"].lower() == career_path.lower()), None)
        if path is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Provide a job_id or a known career_path")
        req, pref, crit = path["core"], path["supporting"], path["core"][:2]
        target = {"type": "career_path", "name": path["name"]}
    return {"target": target, "candidate_skill_count": len(skills), **analyze_gap(skills, req, pref, crit)}


def recommend(db: Session, user_id: uuid.UUID, top_k: int = 5) -> list[dict[str, Any]]:
    skills = candidate_skill_names(db, user_id)
    rv = latest_version_for_candidate(db, user_id)
    profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user_id))
    text = ""
    if rv and rv.parsed:
        p = effective_parsed(rv)
        text = (p.get("summary") or "") + " " + " ".join(e["title_line"] for e in p.get("experience", []))
    if profile and profile.career_goals:
        text += " " + profile.career_goals
    recs = recommend_careers(skills, text, top_k, targets=profile.target_roles if profile else None)
    db.query(CareerRecommendation).filter(CareerRecommendation.user_id == user_id).delete()
    for r in recs:
        db.add(CareerRecommendation(user_id=user_id, career_path=r["career_path"], fit_score=r["fit_score"], reasons=r["reasons"],
                                    matched_skills=r["matched_skills"], missing_skills=r["missing_skills"], progression=r["progression"],
                                    details=r["details"], model_version=MODEL_VERSION))
    db.flush()
    return recs


def create_roadmap(db: Session, user_id: uuid.UUID, job_id: uuid.UUID | None, career_path: str | None, weekly_hours: int | None) -> LearningRoadmap:
    gap = gap_for_target(db, user_id, job_id, career_path)
    profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user_id))
    hours = weekly_hours or (profile.weekly_study_hours if profile else 8)
    plan = build_roadmap(gap["prioritised_gaps"], hours, gap["target"]["name"])
    for old in db.scalars(select(LearningRoadmap).where(LearningRoadmap.user_id == user_id, LearningRoadmap.status == "active")):
        old.status = "archived"
    roadmap = LearningRoadmap(user_id=user_id, target_role=plan["target_role"], target_job_id=job_id, weekly_hours=plan["weekly_hours"],
                              total_weeks=plan["total_weeks"], rationale={**plan["rationale"], "gap_summary": {k: gap[k] for k in ("matching", "partial", "missing", "overall_coverage")}})
    db.add(roadmap)
    db.flush()
    for m in plan["modules"]:
        skill = get_or_create_skill(db, m["skill"])
        mod = RoadmapModule(roadmap_id=roadmap.id, week=m["week"], title=m["title"], skill_id=skill.id if skill else None,
                            objectives=m["objectives"], prerequisites=m["prerequisites"], project=m["project"], study_hours=m["study_hours"])
        db.add(mod)
        db.flush()
        for i, t in enumerate(m["tasks"]):
            res_id = None
            if t["resource_url"]:
                res = db.scalar(select(LearningResource).where(LearningResource.url == t["resource_url"]))
                res_id = res.id if res else None
            db.add(RoadmapTask(module_id=mod.id, position=i, title=t["title"][:300], task_type=t["task_type"], estimated_hours=t["estimated_hours"], resource_id=res_id))
    db.flush()
    db.refresh(roadmap)
    return roadmap


def roadmap_progress(db: Session, roadmap_id: uuid.UUID) -> dict[str, float]:
    rows = db.execute(
        select(func.count(RoadmapTask.id), func.count(RoadmapTask.id).filter(RoadmapTask.is_completed),
               func.coalesce(func.sum(RoadmapTask.estimated_hours), 0), func.coalesce(func.sum(RoadmapTask.estimated_hours).filter(RoadmapTask.is_completed), 0))
        .join(RoadmapModule).where(RoadmapModule.roadmap_id == roadmap_id)
    ).one()
    total, done, hours, done_hours = rows
    return {"tasks_total": total, "tasks_completed": done, "hours_total": float(hours), "hours_completed": float(done_hours),
            "percent": round(100 * done / total, 1) if total else 0.0}


READINESS_WEIGHTS = {"resume_quality": 0.25, "skill_coverage": 0.25, "job_compatibility": 0.20, "learning_progress": 0.15, "interview_preparation": 0.15}


def readiness(db: Session, user_id: uuid.UUID) -> dict[str, Any]:
    """Guidance metric from stored data only. Missing inputs score 0 and are listed so nothing is assumed."""
    comps, missing = {}, []
    rv = latest_version_for_candidate(db, user_id)
    comps["resume_quality"] = (rv.quality_score or 0) / 100 if rv and rv.quality_score is not None else 0.0
    if not rv or rv.quality_score is None:
        missing.append("Analyse a resume")

    rec = db.scalar(select(CareerRecommendation).where(CareerRecommendation.user_id == user_id).order_by(CareerRecommendation.fit_score.desc()).limit(1))
    comps["skill_coverage"] = (rec.details.get("core_coverage", 0) if rec else 0.0)
    if not rec:
        missing.append("Generate career recommendations")

    top = db.scalars(select(JobMatch.final_score).where(JobMatch.candidate_id == user_id).order_by(JobMatch.final_score.desc()).limit(5)).all()
    comps["job_compatibility"] = (sum(top) / len(top) / 100) if top else 0.0
    if not top:
        missing.append("Run job matching")

    rm = db.scalar(select(LearningRoadmap).where(LearningRoadmap.user_id == user_id, LearningRoadmap.status == "active").order_by(LearningRoadmap.created_at.desc()).limit(1))
    comps["learning_progress"] = roadmap_progress(db, rm.id)["percent"] / 100 if rm else 0.0
    if not rm:
        missing.append("Create a learning roadmap")

    scores = db.scalars(select(InterviewSession.overall_score).where(InterviewSession.user_id == user_id, InterviewSession.overall_score.is_not(None)).order_by(InterviewSession.created_at.desc()).limit(3)).all()
    comps["interview_preparation"] = (sum(scores) / len(scores) / 10) if scores else 0.0
    if not scores:
        missing.append("Complete a mock interview")

    total = sum(READINESS_WEIGHTS[k] * v for k, v in comps.items())
    return {
        "score": round(total * 100, 1),
        "components": [{"name": k, "value": round(v, 4), "weight": READINESS_WEIGHTS[k], "contribution": round(100 * READINESS_WEIGHTS[k] * v, 1)} for k, v in comps.items()],
        "missing_inputs": missing,
        "computed_at": datetime.now(UTC).isoformat(),
        "disclaimer": "Career readiness is an internal guidance metric, not an objective measure of employability.",
    }
