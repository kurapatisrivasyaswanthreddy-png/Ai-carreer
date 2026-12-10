import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import AdminUser, CurrentUser, DbSession, Page
from app.models.agent import Agent
from app.models.training import (
    AgentFeedback,
    BenchmarkResult,
    Dataset,
    DatasetVersion,
    KnowledgeDocument,
    ModelEvaluation,
    ModelRegistry,
    TrainingJob,
    TrainingRun,
)
from app.schemas.api import DatasetCreate, FeedbackCreate, FeedbackReview, TrainingJobCreate
from app.training import pipeline
from app.training.status import sync_agents

router = APIRouter(prefix="/training", tags=["training"])


@router.post("/datasets", status_code=status.HTTP_201_CREATED)
def create_dataset(body: DatasetCreate, _user: AdminUser, db: DbSession):
    dv = pipeline.register_section_dataset(db, body.n_resumes, body.seed)
    db.commit()
    return _dv(dv, db.get(Dataset, dv.dataset_id))


def _dv(dv: DatasetVersion, ds: Dataset) -> dict:
    return {"dataset_id": str(ds.id), "name": ds.name, "version_id": str(dv.id), "version": dv.version, "record_count": dv.record_count, "duplicate_count": dv.duplicate_count,
            "split_counts": dv.split_counts, "split_strategy": dv.split_strategy, "sha256": dv.sha256, "validation_report": dv.validation_report, "created_at": dv.created_at.isoformat()}


@router.get("/datasets")
def list_datasets(_user: AdminUser, db: DbSession):
    out = []
    for ds in db.scalars(select(Dataset).order_by(Dataset.created_at)):
        out.append({"id": str(ds.id), "name": ds.name, "description": ds.description, "source": ds.source, "license": ds.license, "license_verified": ds.license_verified,
                    "responsible_agent_id": ds.responsible_agent_id, "task_type": ds.task_type, "is_synthetic": ds.is_synthetic, "contains_personal_data": ds.contains_personal_data,
                    "privacy_status": ds.privacy_status, "quality_status": ds.quality_status, "collection_date": ds.created_at.isoformat(),
                    "versions": [_dv(v, ds) for v in ds.versions]})
    return out


@router.post("/jobs", status_code=status.HTTP_201_CREATED)
def create_job(body: TrainingJobCreate, user: AdminUser, db: DbSession):
    try:
        job = pipeline.create_training_job(db, body.agent_id, body.model_name, body.dataset_version_id, body.params, user.id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from None
    from app.orchestration.celery_app import run_training_task

    try:
        run_training_task.delay(str(job.id))
    except Exception:
        pass  # failure is recorded on the job/run rows
    db.expire_all()
    sync_agents(db)
    return _job(db, db.get(TrainingJob, job.id))


def _job(db, j: TrainingJob) -> dict:
    runs = db.scalars(select(TrainingRun).where(TrainingRun.training_job_id == j.id).order_by(TrainingRun.started_at)).all()
    return {"id": str(j.id), "agent_id": j.agent_id, "model_name": j.model_name, "dataset_version_id": str(j.dataset_version_id), "algorithm": j.algorithm, "params": j.params,
            "status": j.status, "error": j.error, "created_at": j.created_at.isoformat(),
            "runs": [{"id": str(r.id), "status": r.status, "started_at": r.started_at.isoformat(), "finished_at": r.finished_at.isoformat() if r.finished_at else None,
                      "train_metrics": {k: r.train_metrics.get(k) for k in ("accuracy", "macro_f1")}, "validation_metrics": {k: r.validation_metrics.get(k) for k in ("accuracy", "macro_f1")},
                      "log": r.log} for r in runs]}


@router.get("/jobs")
def list_jobs(_user: AdminUser, db: DbSession, page: Page):
    return [_job(db, j) for j in db.scalars(select(TrainingJob).order_by(TrainingJob.created_at.desc()).limit(page.limit).offset(page.offset))]


@router.get("/evaluations")
def evaluations(_user: AdminUser, db: DbSession):
    model_evals = db.execute(select(ModelEvaluation, ModelRegistry).join(ModelRegistry).order_by(ModelEvaluation.created_at.desc()).limit(100)).all()
    bench = db.scalars(select(BenchmarkResult).order_by(BenchmarkResult.created_at.desc()).limit(300)).all()
    return {
        "model_evaluations": [{"id": str(e.id), "model": m.model_name, "version": m.version, "split": e.split, "passed": e.passed, "thresholds": e.thresholds,
                               "metrics": {k: e.metrics.get(k) for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "n", "per_label")},
                               "baseline_metrics": {k: e.baseline_metrics.get(k) for k in ("accuracy", "macro_f1")}, "created_at": e.created_at.isoformat()} for e, m in model_evals],
        "benchmarks": [{"id": str(b.id), "agent_id": b.agent_id, "suite": b.suite, "suite_version": b.suite_version, "passed": b.passed, "case_count": b.case_count,
                        "metrics": b.metrics, "thresholds": b.thresholds, "details": b.details, "created_at": b.created_at.isoformat()} for b in bench],
    }


@router.post("/benchmarks/run")
def run_benchmarks(_user: AdminUser, db: DbSession, agent_id: str | None = None):
    from app.training.benchmarks import SUITES, run_all, run_suite

    if agent_id and agent_id not in SUITES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No benchmark suite for this agent")
    rows = [run_suite(db, agent_id)] if agent_id else run_all(db)
    sync_agents(db)
    return [{"agent_id": r.agent_id, "suite": r.suite, "passed": r.passed, "metrics": r.metrics, "case_count": r.case_count} for r in rows]


@router.get("/models")
def models(_user: AdminUser, db: DbSession):
    rows = db.scalars(select(ModelRegistry).order_by(ModelRegistry.model_name, ModelRegistry.version.desc())).all()
    evals = {e.model_id: e for e in db.scalars(select(ModelEvaluation))}
    return [{"id": str(m.id), "model_name": m.model_name, "version": m.version, "agent_id": m.agent_id, "dataset_version_id": str(m.dataset_version_id) if m.dataset_version_id else None,
             "algorithm": m.algorithm, "params": m.params, "artifact_path": m.artifact_path, "artifact_sha256": m.artifact_sha256,
             "test_macro_f1": m.metrics.get("test", {}).get("macro_f1"), "validation_macro_f1": m.metrics.get("validation", {}).get("macro_f1"),
             "evaluation_passed": evals[m.id].passed if m.id in evals else None, "approval_status": m.approval_status, "deployment_status": m.deployment_status,
             "rollback_version": m.rollback_version, "deployed_at": m.deployed_at.isoformat() if m.deployed_at else None, "created_at": m.created_at.isoformat()} for m in rows]


@router.post("/models/{model_id}/activate")
def activate(model_id: uuid.UUID, user: AdminUser, db: DbSession):
    try:
        m = pipeline.activate_model(db, model_id, user.id)
    except (ValueError, LookupError) as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from None
    sync_agents(db)
    return {"id": str(m.id), "model_name": m.model_name, "version": m.version, "deployment_status": m.deployment_status}


@router.post("/models/{model_id}/rollback")
def rollback(model_id: uuid.UUID, user: AdminUser, db: DbSession):
    try:
        m = pipeline.rollback_model(db, model_id, user.id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from None
    sync_agents(db)
    return {"id": str(m.id), "model_name": m.model_name, "version": m.version, "deployment_status": m.deployment_status}


@router.get("/knowledge")
def knowledge(_user: AdminUser, db: DbSession):
    rows = db.scalars(select(KnowledgeDocument).order_by(KnowledgeDocument.domain, KnowledgeDocument.title, KnowledgeDocument.version.desc())).all()
    return [{"id": str(d.id), "domain": d.domain, "title": d.title, "source_path": d.source_path, "license": d.license, "version": d.version, "is_current": d.is_current,
             "chunk_count": d.chunk_count, "allowed_agents": d.allowed_agents, "embedding_model": d.metadata_.get("embedding_model"), "updated_at": d.updated_at.isoformat()} for d in rows]


@router.post("/knowledge/ingest")
def ingest(_user: AdminUser, db: DbSession):
    from app.ai.rag import ingest_all

    rep = ingest_all(db)
    sync_agents(db)
    return rep


@router.get("/monitoring")
def monitoring(_user: AdminUser, db: DbSession):
    from app.training.monitoring import section_drift

    return {"section_classifier_drift": section_drift(db)}


@router.get("/dashboard")
def dashboard(_user: AdminUser, db: DbSession):
    """Training & agent monitoring summary. Every value is a database count."""
    agents = sync_agents(db)
    statuses = {}
    for a in agents:
        statuses[a.status.value] = statuses.get(a.status.value, 0) + 1
    jobs = dict(db.execute(select(TrainingJob.status, func.count()).group_by(TrainingJob.status)).all())
    models = db.scalars(select(ModelRegistry)).all()
    return {
        "total_agents": len(agents),
        "configured_agents": sum(1 for a in agents if a.status.value != "not_configured"),
        "knowledge_indexed_agents": sum(1 for a in agents if a.status.value not in ("not_configured", "configured")),
        "status_counts": statuses,
        "training_jobs": sum(jobs.values()), "training_jobs_by_status": jobs, "failed_training_jobs": jobs.get("failed", 0),
        "trained_models": len(models), "deployed_models": sum(1 for m in models if m.deployment_status == "active"),
        "model_versions": len(models), "dataset_versions": db.scalar(select(func.count(DatasetVersion.id))),
        "evaluations_passed": db.scalar(select(func.count(BenchmarkResult.id)).where(BenchmarkResult.passed.is_(True))),
        "evaluations_failed": db.scalar(select(func.count(BenchmarkResult.id)).where(BenchmarkResult.passed.is_(False))),
        "knowledge_documents": db.scalar(select(func.count(KnowledgeDocument.id)).where(KnowledgeDocument.is_current.is_(True))),
        "agents": [{"id": a.id, "number": a.number, "name": a.name, "stage": a.stage, "status": a.status.value, "reason": a.status_reason} for a in sorted(agents, key=lambda x: x.number)],
    }


# ---- Feedback (continuous improvement) ----
@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def submit_feedback(body: FeedbackCreate, user: CurrentUser, db: DbSession):
    if db.get(Agent, body.agent_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown agent")
    fb = AgentFeedback(agent_id=body.agent_id, task_id=body.task_id, submitted_by_id=user.id, submitter_role=user.role.value, original_output=body.original_output,
                       corrected_output=body.corrected_output, category=body.category, comment=body.comment)
    db.add(fb)
    db.commit()
    return {"id": str(fb.id), "review_status": fb.review_status}


@router.get("/feedback")
def list_feedback(_user: AdminUser, db: DbSession, page: Page, review_status: str | None = None):
    stmt = select(AgentFeedback)
    if review_status:
        stmt = stmt.where(AgentFeedback.review_status == review_status)
    rows = db.scalars(stmt.order_by(AgentFeedback.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{"id": str(f.id), "agent_id": f.agent_id, "task_id": str(f.task_id) if f.task_id else None, "submitter_role": f.submitter_role, "category": f.category,
             "comment": f.comment, "original_output": f.original_output, "corrected_output": f.corrected_output, "review_status": f.review_status,
             "use_for_training": f.use_for_training, "created_at": f.created_at.isoformat()} for f in rows]


@router.post("/feedback/{feedback_id}/review")
def review_feedback(feedback_id: uuid.UUID, body: FeedbackReview, user: AdminUser, db: DbSession):
    fb = db.get(AgentFeedback, feedback_id)
    if fb is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feedback not found")
    if body.use_for_training and body.review_status != "accepted":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Only accepted feedback can be used for training")
    fb.review_status, fb.reviewed_by_id, fb.reviewed_at, fb.use_for_training = body.review_status, user.id, datetime.now(UTC), body.use_for_training
    db.commit()
    return {"id": str(fb.id), "review_status": fb.review_status, "use_for_training": fb.use_for_training}
