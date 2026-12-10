"""Evidence-based agent status. An agent's status is derived only from records: its instruction file,
indexed knowledge, training jobs, model registry, model evaluations and benchmark results.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.registry import all_agents
from app.core.config import get_settings
from app.models.agent import Agent, AgentStatus as St
from app.models.training import BenchmarkResult, KnowledgeDocument, ModelEvaluation, ModelRegistry, TrainingJob

SECURITY_SUITE_AGENT = "agent_14_privacy_security"


def instruction_path(agent) -> Path:
    return Path(get_settings().agents_dir) / agent.stage / f"{agent.id}.md"


def _latest_bench(db: Session, agent_id: str) -> BenchmarkResult | None:
    return db.scalar(select(BenchmarkResult).where(BenchmarkResult.agent_id == agent_id).order_by(BenchmarkResult.created_at.desc()).limit(1))


def compute_status(db: Session, agent) -> tuple[St, str]:
    from app.training.benchmarks import SUITES

    path = instruction_path(agent)
    if not path.exists():
        return St.NOT_CONFIGURED, f"instruction file missing: {path.name}"
    domains = [d for d in agent.knowledge_domains]
    if domains:
        docs = db.scalars(select(KnowledgeDocument).where(KnowledgeDocument.is_current.is_(True), KnowledgeDocument.domain.in_(domains))).all()
        covered = {d.domain for d in docs if agent.id in d.allowed_agents}
        missing = [d for d in domains if d not in covered]
        if missing:
            return St.CONFIGURED, f"knowledge not indexed for: {', '.join(missing)}"
    if agent.requires_ml_model and agent.id == "agent_01_resume_intelligence":
        job = db.scalar(select(TrainingJob).where(TrainingJob.agent_id == agent.id).order_by(TrainingJob.created_at.desc()).limit(1))
        if job is None:
            return St.TRAINING_PENDING, "no training job yet for the section classifier"
        if job.status in ("pending", "running"):
            return St.TRAINING_RUNNING if job.status == "running" else St.TRAINING_PENDING, f"training job {job.status}"
        model = db.scalar(select(ModelRegistry).where(ModelRegistry.agent_id == agent.id).order_by(ModelRegistry.created_at.desc()).limit(1))
        if model is None:
            return St.TRAINING_COMPLETED if job.status == "completed" else St.TRAINING_PENDING, f"last training job {job.status}; no registered model"
        ev = db.scalar(select(ModelEvaluation).where(ModelEvaluation.model_id == model.id).order_by(ModelEvaluation.created_at.desc()).limit(1))
        if ev is None:
            return St.EVALUATION_PENDING, f"model v{model.version} not evaluated"
        if not ev.passed:
            return St.EVALUATION_FAILED, f"model v{model.version} failed held-out evaluation"
    if agent.id not in SUITES:
        return (St.KNOWLEDGE_INDEXED if domains else St.CONFIGURED), "no benchmark suite defined for this agent yet; not production-ready"
    bench = _latest_bench(db, agent.id)
    if bench is None:
        return St.EVALUATION_PENDING, f"benchmark '{SUITES[agent.id][0]}' has not been run"
    if not bench.passed and bench.case_count == 0:
        return St.EVALUATION_PENDING, f"benchmark '{bench.suite}' has no observed cases yet"
    if not bench.passed:
        return St.EVALUATION_FAILED, f"benchmark '{bench.suite}' failed"
    sec = _latest_bench(db, SECURITY_SUITE_AGENT)
    if sec is None or not sec.passed:
        return St.EVALUATION_PASSED, "own benchmark passed; platform security suite has not passed"
    if agent.requires_ml_model and agent.id == "agent_01_resume_intelligence":
        active = db.scalar(select(ModelRegistry).where(ModelRegistry.agent_id == agent.id, ModelRegistry.deployment_status == "active"))
        if active is None:
            return St.EVALUATION_PASSED, "evaluation passed; model not yet activated"
        if drift_flag(db):
            return St.RETRAINING_REQUIRED, "input drift above threshold"
    return St.DEPLOYED, f"benchmark '{bench.suite}' and security suite passed"


def drift_flag(db: Session) -> bool:
    from app.training.monitoring import section_drift

    rep = section_drift(db)
    return bool(rep.get("drift_detected"))


def sync_agents(db: Session) -> list[Agent]:
    rows = []
    for agent in all_agents().values():
        row = db.get(Agent, agent.id)
        if row is None:
            row = Agent(id=agent.id, number=agent.number, name=agent.name, stage=agent.stage, description=agent.description)
            db.add(row)
        path = instruction_path(agent)
        row.name, row.stage, row.description = agent.name, agent.stage, agent.description
        row.knowledge_domains, row.tools, row.requires_ml_model = agent.knowledge_domains, agent.tools, agent.requires_ml_model
        row.instruction_path = str(path.relative_to(Path(get_settings().agents_dir).parent)).replace("\\", "/") if path.exists() else None
        row.instruction_sha256 = hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None
        rows.append(row)
    db.flush()
    for row in rows:
        row.status, row.status_reason = compute_status(db, all_agents()[row.id])
    db.commit()
    return rows
