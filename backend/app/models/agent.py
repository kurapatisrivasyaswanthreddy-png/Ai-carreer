import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin, str_enum


class AgentStatus(str, enum.Enum):
    NOT_CONFIGURED = "not_configured"
    CONFIGURED = "configured"
    KNOWLEDGE_INDEXED = "knowledge_indexed"
    TRAINING_PENDING = "training_pending"
    TRAINING_RUNNING = "training_running"
    TRAINING_COMPLETED = "training_completed"
    EVALUATION_PENDING = "evaluation_pending"
    EVALUATION_PASSED = "evaluation_passed"
    EVALUATION_FAILED = "evaluation_failed"
    DEPLOYED = "deployed"
    RETRAINING_REQUIRED = "retraining_required"


class Agent(TimestampMixin, Base):
    __tablename__ = "agents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # e.g. agent_01_resume_intelligence
    number: Mapped[int] = mapped_column(Integer, unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    stage: Mapped[str] = mapped_column(String(32), nullable=False)  # departmental|validation|specialist|chief|communication
    description: Mapped[str] = mapped_column(Text, nullable=False)
    instruction_path: Mapped[str | None] = mapped_column(String(300))
    instruction_sha256: Mapped[str | None] = mapped_column(String(64))
    knowledge_domains: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    tools: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    requires_ml_model: Mapped[bool] = mapped_column(nullable=False, default=False)
    # Status is recomputed from evidence (instruction file, indexed docs, model registry, benchmarks).
    status: Mapped[AgentStatus] = mapped_column(str_enum(AgentStatus, "agent_status"), nullable=False, default=AgentStatus.NOT_CONFIGURED)
    status_reason: Mapped[str | None] = mapped_column(Text)
    enabled: Mapped[bool] = mapped_column(nullable=False, default=True)


class AgentWorkflow(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "agent_workflows"
    __table_args__ = (UniqueConstraint("idempotency_key"),)

    workflow_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    requested_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    subject_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    idempotency_key: Mapped[str | None] = mapped_column(String(128))
    status: Mapped[str] = mapped_column(String(32), index=True, nullable=False, default="running")
    # running|completed|completed_with_warnings|failed|awaiting_human_review
    input_data: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    routed_agents: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    final_report: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    correction_rounds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AgentTask(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "agent_tasks"

    workflow_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_workflows.id", ondelete="CASCADE"), index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True, nullable=False)
    task_type: Mapped[str] = mapped_column(String(64), nullable=False)
    input_data: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")  # pending|running|succeeded|failed|timed_out
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    timeout_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=60)


class AgentExecution(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "agent_executions"

    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_tasks.id", ondelete="CASCADE"), index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True, nullable=False)
    attempt: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_ms: Mapped[float | None] = mapped_column(Float)
    model_version: Mapped[str | None] = mapped_column(String(64))


class AgentMessage(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "agent_messages"

    workflow_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_workflows.id", ondelete="CASCADE"), index=True, nullable=False)
    sender: Mapped[str] = mapped_column(String(64), nullable=False)
    recipient: Mapped[str] = mapped_column(String(64), nullable=False)
    message_type: Mapped[str] = mapped_column(String(32), nullable=False)  # task|result|validation|correction_request|report
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)


class AgentOutput(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Standard response envelope of one successful agent execution."""

    __tablename__ = "agent_outputs"

    execution_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_executions.id", ondelete="CASCADE"), unique=True, nullable=False)
    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_tasks.id", ondelete="CASCADE"), index=True, nullable=False)
    workflow_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_workflows.id", ondelete="CASCADE"), index=True, nullable=False)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True, nullable=False)
    envelope: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False)
    accepted: Mapped[bool | None] = mapped_column()  # set by the Chief after validation


class AgentValidation(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "agent_validations"

    workflow_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("agent_workflows.id", ondelete="CASCADE"), index=True, nullable=False)
    output_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("agent_outputs.id", ondelete="CASCADE"), index=True)
    validator_agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), nullable=False)
    target_agent_id: Mapped[str | None] = mapped_column(String(64))
    passed: Mapped[bool] = mapped_column(nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="info")  # info|warning|error|critical
    findings: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)


class AgentError(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "agent_errors"

    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True, nullable=False)
    task_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("agent_tasks.id", ondelete="CASCADE"))
    execution_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("agent_executions.id", ondelete="CASCADE"))
    error_type: Mapped[str] = mapped_column(String(120), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    retryable: Mapped[bool] = mapped_column(nullable=False, default=False)


class AgentMetric(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "agent_metrics"

    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True, nullable=False)
    metric: Mapped[str] = mapped_column(String(64), nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    window: Mapped[str] = mapped_column(String(32), nullable=False, default="execution")
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
