"""Celery for background work. With REDIS_URL unset, tasks execute eagerly in-process (local dev, tests).

Run a worker (with Redis):  celery -A app.orchestration.celery_app worker --loglevel=info --pool=solo
"""

from __future__ import annotations

import uuid

from celery import Celery

from app.core.config import get_settings

settings = get_settings()
celery = Celery("aicip", broker=settings.redis_url or "memory://", backend=settings.redis_url or "cache+memory://")
celery.conf.update(
    task_always_eager=not settings.redis_url,
    task_eager_propagates=True,
    task_acks_late=True,
    task_time_limit=600,
    worker_prefetch_multiplier=1,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
)


@celery.task(name="workflows.run", bind=True, max_retries=0)
def run_workflow_task(self, workflow_id: str, requester: dict) -> str:
    from app.agents.base import Requester
    from app.database.session import SessionLocal
    from app.orchestration.chief import run_workflow

    db = SessionLocal()
    try:
        req = Requester(user_id=uuid.UUID(requester["user_id"]) if requester.get("user_id") else None, role=requester["role"],
                        company_id=uuid.UUID(requester["company_id"]) if requester.get("company_id") else None)
        return run_workflow(db, uuid.UUID(workflow_id), req).status
    finally:
        db.close()


@celery.task(name="training.run")
def run_training_task(job_id: str) -> str:
    from app.database.session import SessionLocal
    from app.models.training import TrainingJob
    from app.training.pipeline import run_section_training

    db = SessionLocal()
    try:
        job = db.get(TrainingJob, uuid.UUID(job_id))
        entry = run_section_training(db, job)
        return str(entry.id)
    finally:
        db.close()


@celery.task(name="jobs.expire")
def expire_jobs_task() -> int:
    from app.database.session import SessionLocal
    from app.services.jobs import expire_jobs

    db = SessionLocal()
    try:
        n = expire_jobs(db)
        db.commit()
        return n
    finally:
        db.close()
