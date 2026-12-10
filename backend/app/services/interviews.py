"""Mock interview sessions: generation, answer evaluation and history."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.ai.interview import EVALUATOR_VERSION, evaluate_answer, generate_questions
from app.models.interview import InterviewAnswer, InterviewFeedback, InterviewQuestion, InterviewSession
from app.models.job import Job, JobSkill
from app.services.resumes import effective_parsed, latest_version_for_candidate
from app.services.skills import candidate_skill_names


def create_session(db: Session, user_id: uuid.UUID, target_role: str, job_id: uuid.UUID | None, count: int) -> InterviewSession:
    skills = candidate_skill_names(db, user_id)
    if job_id:
        job = db.scalar(select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill)).where(Job.id == job_id))
        if job is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Job not found")
        skills = {js.skill.name for js in job.skills} | skills
        target_role = target_role or job.title
    rv = latest_version_for_candidate(db, user_id)
    resume = effective_parsed(rv) if rv and rv.parsed else None
    qs = generate_questions(sorted(skills), resume, count)
    if not qs:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "No questions available for this profile")
    session = InterviewSession(user_id=user_id, target_role=target_role[:200], job_id=job_id)
    db.add(session)
    db.flush()
    for i, q in enumerate(qs):
        db.add(InterviewQuestion(session_id=session.id, position=i, category=q["category"], skill=q["skill"], difficulty=q["difficulty"],
                                 question=q["question"], reference_points=q["reference_points"], source=q["source"]))
    db.flush()
    db.refresh(session)
    return session


def get_session(db: Session, user_id: uuid.UUID, session_id: uuid.UUID) -> InterviewSession:
    s = db.scalar(select(InterviewSession).options(selectinload(InterviewSession.questions).selectinload(InterviewQuestion.answer).selectinload(InterviewAnswer.feedback))
                  .where(InterviewSession.id == session_id))
    if s is None or s.user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview session not found")
    return s


def submit_answer(db: Session, user_id: uuid.UUID, question_id: uuid.UUID, answer_text: str) -> dict[str, Any]:
    q = db.get(InterviewQuestion, question_id)
    if q is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    session = get_session(db, user_id, q.session_id)
    result = evaluate_answer(q.question, q.reference_points, answer_text)
    if q.answer:
        db.delete(q.answer)
        db.flush()
    ans = InterviewAnswer(question_id=q.id, answer_text=answer_text[:10000])
    db.add(ans)
    db.flush()
    db.add(InterviewFeedback(answer_id=ans.id, technical_accuracy=result["technical_accuracy"], relevance=result["relevance"], clarity=result["clarity"],
                             completeness=result["completeness"], problem_solving=result["problem_solving"], overall=result["overall"],
                             covered_points=result["covered_points"], missed_points=result["missed_points"], suggestions=result["suggestions"],
                             evaluator_version=EVALUATOR_VERSION))
    db.flush()
    db.expire(session)
    session = get_session(db, user_id, session.id)
    answered = [qq for qq in session.questions if qq.answer and qq.answer.feedback]
    if len(answered) == len(session.questions):
        session.status = "completed"
    if answered:
        session.overall_score = round(sum(qq.answer.feedback.overall for qq in answered) / len(answered), 1)
        weakest = sorted(answered, key=lambda qq: qq.answer.feedback.overall)[:2]
        session.summary = {
            "answered": len(answered), "total": len(session.questions),
            "by_category": {c: round(sum(qq.answer.feedback.overall for qq in answered if qq.category == c) / max(1, sum(1 for qq in answered if qq.category == c)), 1)
                            for c in {qq.category for qq in answered}},
            "focus_areas": [f"{qq.skill or qq.category}: {', '.join(qq.answer.feedback.missed_points[:2])}" for qq in weakest if qq.answer.feedback.missed_points],
        }
    return {"question_id": str(q.id), **result, "session_status": session.status, "session_score": session.overall_score}
