"""Model -> JSON dict helpers shared by routers."""

from __future__ import annotations

from typing import Any

from app.models.agent import AgentWorkflow
from app.models.application import Application
from app.models.job import Job
from app.models.learning import LearningRoadmap
from app.models.recruitment import Offer


def job(j: Job, full: bool = False) -> dict[str, Any]:
    d = {
        "id": str(j.id), "title": j.title, "company_name": j.company_name, "company_id": str(j.company_id) if j.company_id else None,
        "location": j.location, "is_remote": j.is_remote, "employment_type": j.employment_type, "category": j.category,
        "experience_min": j.experience_min, "experience_max": j.experience_max, "salary_min": j.salary_min, "salary_max": j.salary_max,
        "salary_currency": j.salary_currency, "application_deadline": j.application_deadline.isoformat() if j.application_deadline else None,
        "application_url": j.application_url, "source": j.source, "source_url": j.source_url, "verification_status": j.verification_status.value,
        "status": j.status.value, "published_at": j.published_at.isoformat() if j.published_at else None,
        "required_skills": [js.skill.name for js in j.skills if js.importance == "required"],
        "preferred_skills": [js.skill.name for js in j.skills if js.importance == "preferred"],
        "critical_skills": [js.skill.name for js in j.skills if js.is_critical],
    }
    if full:
        d["description"] = j.description
    else:
        d["description_preview"] = j.description[:280]
    return d


def application(a: Application, with_job: bool = True) -> dict[str, Any]:
    d = {
        "id": str(a.id), "job_id": str(a.job_id), "candidate_id": str(a.candidate_id), "status": a.status.value,
        "applied_at": a.applied_at.isoformat() if a.applied_at else None, "created_at": a.created_at.isoformat(),
        "last_activity_at": a.last_activity_at.isoformat() if a.last_activity_at else None,
        "follow_up_at": a.follow_up_at.isoformat() if a.follow_up_at else None,
        "candidate_notes": a.candidate_notes, "cover_letter": a.cover_letter,
        "resume_version_id": str(a.resume_version_id) if a.resume_version_id else None,
    }
    if with_job and a.job is not None:
        d["job"] = {"title": a.job.title, "company_name": a.job.company_name, "location": a.job.location, "status": a.job.status.value}
    return d


def roadmap(r: LearningRoadmap, progress: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(r.id), "target_role": r.target_role, "weekly_hours": r.weekly_hours, "total_weeks": r.total_weeks, "status": r.status,
        "created_at": r.created_at.isoformat(), "rationale": r.rationale, "progress": progress,
        "modules": [{
            "id": str(m.id), "week": m.week, "title": m.title, "objectives": m.objectives, "prerequisites": m.prerequisites, "project": m.project,
            "study_hours": m.study_hours,
            "tasks": [{"id": str(t.id), "title": t.title, "task_type": t.task_type, "estimated_hours": t.estimated_hours, "is_completed": t.is_completed,
                       "completed_at": t.completed_at.isoformat() if t.completed_at else None, "notes": t.notes,
                       "resource": {"title": t.resource.title, "url": t.resource.url, "provider": t.resource.provider} if t.resource else None} for t in m.tasks],
        } for m in r.modules],
    }


def offer(o: Offer, include_letter: bool = True) -> dict[str, Any]:
    d = {
        "id": str(o.id), "application_id": str(o.application_id), "status": o.status.value, "designation": o.designation,
        "salary_amount": o.salary_amount, "salary_currency": o.salary_currency, "salary_period": o.salary_period,
        "joining_date": o.joining_date.isoformat(), "reporting_location": o.reporting_location, "response_deadline": o.response_deadline.isoformat(),
        "hr_contact_name": o.hr_contact_name, "hr_contact_email": o.hr_contact_email, "created_at": o.created_at.isoformat(),
        "authorized_at": o.authorized_at.isoformat() if o.authorized_at else None, "authorized_by_id": str(o.authorized_by_id) if o.authorized_by_id else None,
        "sent_at": o.sent_at.isoformat() if o.sent_at else None, "has_pdf": bool(o.pdf_path), "generated_by_agent": o.generated_by_agent,
    }
    if include_letter:
        d["letter_text"] = o.letter_text
        d["employment_conditions"] = o.template.employment_conditions if o.template else None
        d["company_name"] = o.application.job.company_name if o.application and o.application.job else None
    return d


def workflow(w: AgentWorkflow) -> dict[str, Any]:
    return {
        "id": str(w.id), "workflow_type": w.workflow_type, "status": w.status, "routed_agents": w.routed_agents, "correction_rounds": w.correction_rounds,
        "created_at": w.created_at.isoformat(), "started_at": w.started_at.isoformat() if w.started_at else None,
        "finished_at": w.finished_at.isoformat() if w.finished_at else None, "report": w.final_report,
    }
