"""Agent interface and the standard response envelope shared by all 21 agents."""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, ClassVar, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session


class Evidence(BaseModel):
    """A pointer to the record or document a claim is based on."""

    kind: Literal["db_record", "knowledge", "computation", "external"]
    ref: str  # e.g. "resume_versions:<uuid>", "knowledge_documents:<uuid>@v2", "formula:matching-v1"
    description: str
    detail: dict[str, Any] = Field(default_factory=dict)


class AgentEnvelope(BaseModel):
    """Standard agent response (section 13 of the spec)."""

    model_config = ConfigDict(extra="forbid")

    agent_id: str
    agent_name: str
    task_id: uuid.UUID
    workflow_id: uuid.UUID
    execution_status: Literal["succeeded", "failed", "timed_out", "skipped"]
    input_reference: dict[str, Any]
    output_data: dict[str, Any]
    evidence_sources: list[Evidence]
    confidence_score: float = Field(ge=0, le=1)
    warnings: list[str]
    processing_timestamp: datetime
    execution_duration: float  # milliseconds


@dataclass
class Requester:
    user_id: uuid.UUID | None
    role: str  # candidate|recruiter|hr|admin|system
    company_id: uuid.UUID | None = None


@dataclass
class AgentContext:
    db: Session
    requester: Requester
    workflow_id: uuid.UUID
    task_id: uuid.UUID
    agent_id: str
    evidence: list[Evidence] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def cite(self, kind: str, ref: str, description: str, **detail: Any) -> None:
        self.evidence.append(Evidence(kind=kind, ref=ref, description=description, detail=detail))

    def warn(self, message: str) -> None:
        self.warnings.append(message)

    def retrieve(self, query: str, k: int = 3, domains: list[str] | None = None) -> list[dict[str, Any]]:
        """RAG over knowledge documents this agent is authorised to read; each hit is cited as evidence."""
        from app.ai.rag import retrieve

        hits = retrieve(self.db, self.agent_id, query, k=k, domains=domains)
        for h in hits:
            src = h["source"]
            self.cite("knowledge", f"knowledge_documents:{src['document_id']}@v{src['version']}", src["title"], heading=h["heading"], similarity=h["similarity"])
        return hits


class AgentError(Exception):
    """Non-retryable failure with a user-safe message."""

    retryable = False


class RetryableAgentError(AgentError):
    retryable = True


@dataclass
class AgentResult:
    output: BaseModel
    confidence: float


class BaseAgent:
    id: ClassVar[str]
    number: ClassVar[int]
    name: ClassVar[str]
    stage: ClassVar[str]
    description: ClassVar[str]
    responsibilities: ClassVar[list[str]]
    input_model: ClassVar[type[BaseModel]]
    output_model: ClassVar[type[BaseModel]]
    knowledge_domains: ClassVar[list[str]] = []
    tools: ClassVar[list[str]] = []
    requires_ml_model: ClassVar[bool] = False
    timeout_seconds: ClassVar[float] = 60.0
    max_attempts: ClassVar[int] = 2
    # Fields in output_data that QA requires to be non-empty.
    required_output_fields: ClassVar[list[str]] = []

    def execute(self, ctx: AgentContext, inp: BaseModel) -> AgentResult:  # pragma: no cover - interface
        raise NotImplementedError

    @classmethod
    def describe(cls) -> dict[str, Any]:
        return {
            "id": cls.id, "number": cls.number, "name": cls.name, "stage": cls.stage, "description": cls.description,
            "responsibilities": cls.responsibilities, "knowledge_domains": cls.knowledge_domains, "tools": cls.tools,
            "requires_ml_model": cls.requires_ml_model, "timeout_seconds": cls.timeout_seconds, "max_attempts": cls.max_attempts,
            "input_schema": cls.input_model.model_json_schema(), "output_schema": cls.output_model.model_json_schema(),
        }
