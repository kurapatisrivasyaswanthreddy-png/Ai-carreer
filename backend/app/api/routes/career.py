"""Skills, career, roadmap, interview and assistant endpoints (candidate-facing AI)."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.ai import knowledge as kb
from app.api import serializers
from app.api.deps import CandidateUser, CurrentUser, DbSession
from app.api.workflow_helpers import run_agent_workflow
from app.models.interview import InterviewAnswer, InterviewQuestion, InterviewSession
from app.models.learning import LearningRoadmap, RoadmapModule, RoadmapTask
from app.models.resume import Skill
from app.schemas.api import AssistantAsk, InterviewEvaluate, InterviewGenerate, RoadmapRequest, SkillAnalyzeRequest, TaskUpdate
from app.services import career as career_service
from app.services import interviews as interview_service

router = APIRouter(tags=["career"])


# ---- Skills ----
@router.get("/skills")
def list_skills(db: DbSession, _user: CurrentUser, q: str | None = None, category: str | None = None):
    stmt = select(Skill).order_by(Skill.name)
    if q:
        stmt = stmt.where(Skill.normalized_name.like(f"%{q.lower()}%"))
    if category:
        stmt = stmt.where(Skill.category == category)
    return [{"id": str(s.id), "name": s.name, "category": s.category, "aliases": s.aliases, "learning_hours": s.learning_hours} for s in db.scalars(stmt.limit(500))]


@router.get("/skills/career-paths")
def career_paths(_user: CurrentUser):
    return [{"name": p["name"], "summary": p["summary"], "core": p["core"], "supporting": p["supporting"], "progression": p["progression"]} for p in kb.career_paths()]


@router.post("/skills/analyze")
def analyze_skills(body: SkillAnalyzeRequest, user: CandidateUser, db: DbSession):
    params = {"job_id": str(body.job_id) if body.job_id else None, "career_path": body.career_path}
    return run_agent_workflow(db, user, "skill_gap", {k: v for k, v in params.items() if v}, "agent_04_skill_gap")


@router.get("/skills/gaps")
def skill_gaps(user: CandidateUser, db: DbSession, job_id: uuid.UUID | None = None, career_path: str | None = None):
    if not job_id and not career_path:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Provide job_id or career_path")
    return career_service.gap_for_target(db, user.id, job_id, career_path)


# ---- Career ----
@router.post("/career/recommendations")
def recommendations(user: CandidateUser, db: DbSession):
    return run_agent_workflow(db, user, "career_guidance", {}, "agent_05_career_path")


@router.get("/career/readiness")
def readiness(user: CandidateUser, db: DbSession):
    return career_service.readiness(db, user.id)


@router.post("/career/certifications")
def certifications(user: CandidateUser, db: DbSession, career_path: str | None = None):
    return run_agent_workflow(db, user, "certification_advice", {"career_path": career_path} if career_path else {}, "agent_18_certification_intelligence")


@router.get("/career/market")
def market(user: CurrentUser, db: DbSession, days: int = 90):
    return run_agent_workflow(db, user, "market_report", {"days": days}, "agent_16_career_market_intelligence")


@router.get("/career/salary")
def salary(user: CurrentUser, db: DbSession, role: str | None = None, location: str | None = None, min_experience: float | None = None, max_experience: float | None = None):
    params = {"role": role, "location": location, "min_experience": min_experience, "max_experience": max_experience}
    return run_agent_workflow(db, user, "salary_insight", {k: v for k, v in params.items() if v is not None}, "agent_17_salary_intelligence")


@router.post("/career/report")
def full_report(user: CandidateUser, db: DbSession):
    """Full multi-agent career report (Chief orchestrates matching, career, tracking, gap, certification, analytics, mentor)."""
    from app.orchestration.chief import run_now

    wf = run_now(db, user, "full_career_report", {})
    return serializers.workflow(wf)


@router.post("/assistant/ask")
def ask(body: AssistantAsk, user: CandidateUser, db: DbSession):
    return run_agent_workflow(db, user, "mentor", {"question": body.question}, "agent_19_career_mentor")


# ---- Roadmap ----
def _load_roadmap(db, rid):
    return db.scalar(select(LearningRoadmap).options(selectinload(LearningRoadmap.modules).selectinload(RoadmapModule.tasks).selectinload(RoadmapTask.resource)).where(LearningRoadmap.id == rid))


@router.post("/roadmap/generate")
def generate_roadmap(body: RoadmapRequest, user: CandidateUser, db: DbSession):
    params = {"job_id": str(body.job_id) if body.job_id else None, "career_path": body.career_path, "weekly_hours": body.weekly_hours}
    res = run_agent_workflow(db, user, "learning_plan", {k: v for k, v in params.items() if v}, "agent_06_learning_roadmap")
    rm = _load_roadmap(db, uuid.UUID(res["result"]["roadmap_id"]))
    return {**res, "roadmap": serializers.roadmap(rm, career_service.roadmap_progress(db, rm.id))}


@router.get("/roadmap")
def get_roadmap(user: CandidateUser, db: DbSession, include_archived: bool = False):
    stmt = select(LearningRoadmap.id).where(LearningRoadmap.user_id == user.id)
    if not include_archived:
        stmt = stmt.where(LearningRoadmap.status == "active")
    ids = db.scalars(stmt.order_by(LearningRoadmap.created_at.desc())).all()
    return [serializers.roadmap(_load_roadmap(db, i), career_service.roadmap_progress(db, i)) for i in ids]


@router.patch("/roadmap/tasks/{task_id}")
def update_task(task_id: uuid.UUID, body: TaskUpdate, user: CandidateUser, db: DbSession):
    task = db.get(RoadmapTask, task_id)
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")
    rm = db.get(LearningRoadmap, db.get(RoadmapModule, task.module_id).roadmap_id)
    if rm.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")
    task.is_completed = body.is_completed
    task.completed_at = datetime.now(UTC) if body.is_completed else None
    if body.notes is not None:
        task.notes = body.notes
    db.flush()
    progress = career_service.roadmap_progress(db, rm.id)
    if progress["tasks_total"] and progress["tasks_completed"] == progress["tasks_total"]:
        rm.status = "completed"
    db.commit()
    return {"task_id": str(task.id), "is_completed": task.is_completed, "progress": progress}


# ---- Interview ----
def _session(s: InterviewSession) -> dict:
    return {"id": str(s.id), "target_role": s.target_role, "job_id": str(s.job_id) if s.job_id else None, "status": s.status, "overall_score": s.overall_score,
            "summary": s.summary, "created_at": s.created_at.isoformat(),
            "questions": [{"id": str(q.id), "position": q.position, "category": q.category, "skill": q.skill, "difficulty": q.difficulty, "question": q.question,
                           "source": q.source, "answer": q.answer.answer_text if q.answer else None,
                           "feedback": ({k: getattr(q.answer.feedback, k) for k in ("technical_accuracy", "relevance", "clarity", "completeness", "problem_solving", "overall",
                                                                                     "covered_points", "missed_points", "suggestions", "evaluator_version")}
                                        if q.answer and q.answer.feedback else None)} for q in s.questions]}


@router.post("/interview/generate")
def interview_generate(body: InterviewGenerate, user: CandidateUser, db: DbSession):
    params = {"target_role": body.target_role, "count": body.count, **({"job_id": str(body.job_id)} if body.job_id else {})}
    res = run_agent_workflow(db, user, "interview_prep", params, "agent_07_interview_intelligence")
    s = interview_service.get_session(db, user.id, uuid.UUID(res["result"]["session_id"]))
    return {**res, "session": _session(s)}


@router.post("/interview/evaluate")
def interview_evaluate(body: InterviewEvaluate, user: CandidateUser, db: DbSession):
    out = interview_service.submit_answer(db, user.id, body.question_id, body.answer)
    db.commit()
    return out


@router.get("/interview/history")
def interview_history(user: CandidateUser, db: DbSession):
    ids = db.scalars(select(InterviewSession.id).where(InterviewSession.user_id == user.id).order_by(InterviewSession.created_at.desc()).limit(50)).all()
    return [_session(interview_service.get_session(db, user.id, i)) for i in ids]


@router.get("/interview/sessions/{session_id}")
def interview_session(session_id: uuid.UUID, user: CandidateUser, db: DbSession):
    return _session(interview_service.get_session(db, user.id, session_id))
