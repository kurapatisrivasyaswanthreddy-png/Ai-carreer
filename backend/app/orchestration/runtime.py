"""Agent execution runtime: isolation, timeouts, retries, idempotency and persistence of every execution."""

from __future__ import annotations

import hashlib
import json
import logging
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.exc import OperationalError

from app.agents.base import AgentContext, AgentEnvelope, AgentError, BaseAgent, Requester
from app.database.session import SessionLocal
from app.models.agent import AgentError as AgentErrorRow
from app.models.agent import AgentExecution, AgentMessage, AgentMetric, AgentOutput, AgentTask

log = logging.getLogger("aicip.agents")
_pool = ThreadPoolExecutor(max_workers=16, thread_name_prefix="agent")
# Separate pool for fan-out so a dispatcher thread never waits on a worker from its own exhausted pool.
_dispatch_pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="agent-dispatch")


def idempotency_key(*parts: Any) -> str:
    return hashlib.sha256(json.dumps(parts, sort_keys=True, default=str).encode()).hexdigest()


def _attempt(agent: BaseAgent, task_id: uuid.UUID, workflow_id: uuid.UUID, requester: Requester, inp_data: dict[str, Any], attempt: int):
    """Runs in a worker thread with its own DB session. Commits domain changes and the execution record together."""
    db = SessionLocal()
    started = datetime.now(UTC)
    t0 = time.perf_counter()
    execution = AgentExecution(task_id=task_id, agent_id=agent.id, attempt=attempt, status="running", started_at=started)
    db.add(execution)
    db.commit()
    ctx = AgentContext(db=db, requester=requester, workflow_id=workflow_id, task_id=task_id, agent_id=agent.id)
    try:
        inp = agent.input_model.model_validate(inp_data)
        result = agent.execute(ctx, inp)
        output = agent.output_model.model_validate(result.output.model_dump(mode="json"))
        duration = (time.perf_counter() - t0) * 1000
        envelope = AgentEnvelope(
            agent_id=agent.id, agent_name=agent.name, task_id=task_id, workflow_id=workflow_id, execution_status="succeeded",
            input_reference=inp.model_dump(mode="json"), output_data=output.model_dump(mode="json"), evidence_sources=ctx.evidence,
            confidence_score=round(max(0.0, min(1.0, result.confidence)), 4), warnings=ctx.warnings,
            processing_timestamp=datetime.now(UTC), execution_duration=round(duration, 2),
        )
        execution.status = "succeeded"
        execution.finished_at = datetime.now(UTC)
        execution.duration_ms = duration
        row = AgentOutput(execution_id=execution.id, task_id=task_id, workflow_id=workflow_id, agent_id=agent.id,
                          envelope=envelope.model_dump(mode="json"), confidence_score=envelope.confidence_score)
        db.add(row)
        db.add(AgentMetric(agent_id=agent.id, metric="duration_ms", value=duration))
        db.add(AgentMetric(agent_id=agent.id, metric="confidence", value=envelope.confidence_score))
        db.commit()
        return envelope, str(row.id), None
    except Exception as exc:  # isolate every agent failure
        db.rollback()
        retryable = isinstance(exc, (OperationalError, TimeoutError)) or getattr(exc, "retryable", False)
        code = getattr(exc, "status_code", None)
        if isinstance(exc, HTTPException):  # domain services raise HTTP errors with user-safe details
            message, retryable = str(exc.detail), False
        elif isinstance(exc, (AgentError, ValidationError, ValueError, LookupError)):
            message = str(exc)
        else:
            message = f"{type(exc).__name__}: internal agent error"
        if not isinstance(exc, (AgentError, ValidationError, HTTPException)):
            log.exception("agent %s failed", agent.id)
        execution = db.get(AgentExecution, execution.id)
        execution.status = "failed"
        execution.finished_at = datetime.now(UTC)
        execution.duration_ms = (time.perf_counter() - t0) * 1000
        db.add(AgentErrorRow(agent_id=agent.id, task_id=task_id, execution_id=execution.id, error_type=type(exc).__name__, message=message[:2000], retryable=retryable))
        db.add(AgentMetric(agent_id=agent.id, metric="failure", value=1))
        db.commit()
        return None, None, (message, retryable, code)
    finally:
        db.close()


def run_agent(db, agent: BaseAgent, workflow_id: uuid.UUID, requester: Requester, inp_data: dict[str, Any], task_type: str = "execute") -> dict[str, Any]:
    """Create a task, run it with timeout + retries, return {'envelope', 'output_id', 'status', 'error'}."""
    task = AgentTask(workflow_id=workflow_id, agent_id=agent.id, task_type=task_type, input_data=json.loads(json.dumps(inp_data, default=str)),
                     status="running", max_attempts=agent.max_attempts, timeout_seconds=agent.timeout_seconds)
    db.add(task)
    db.add(AgentMessage(workflow_id=workflow_id, sender="agent_20_chief_orchestrator", recipient=agent.id, message_type="task", payload={"task_type": task_type, "input": task.input_data}))
    db.commit()

    last_error = None
    for attempt in range(1, agent.max_attempts + 1):
        task.attempts = attempt
        future = _pool.submit(_attempt, agent, task.id, workflow_id, requester, task.input_data, attempt)
        try:
            envelope, output_id, error = future.result(timeout=agent.timeout_seconds)
        except FutureTimeout:
            envelope, output_id, error = None, None, (f"timed out after {agent.timeout_seconds}s", True, 504)
            db.add(AgentErrorRow(agent_id=agent.id, task_id=task.id, error_type="Timeout", message=error[0], retryable=True))
            task.status = "timed_out"
        if envelope is not None:
            task.status = "succeeded"
            db.add(AgentMessage(workflow_id=workflow_id, sender=agent.id, recipient="agent_20_chief_orchestrator", message_type="result",
                                payload={"output_id": output_id, "confidence": envelope.confidence_score, "warnings": envelope.warnings}))
            db.commit()
            return {"envelope": envelope, "output_id": output_id, "status": "succeeded", "error": None, "error_code": None}
        last_error = error
        if not error[1]:
            break
    task.status = "timed_out" if last_error and last_error[0].startswith("timed out") else "failed"
    db.add(AgentMessage(workflow_id=workflow_id, sender=agent.id, recipient="agent_20_chief_orchestrator", message_type="result", payload={"error": last_error[0] if last_error else None}))
    db.commit()
    return {"envelope": None, "output_id": None, "status": task.status, "error": last_error[0] if last_error else "unknown error", "error_code": last_error[2] if last_error else None}


def run_parallel(db, items: list[tuple[BaseAgent, dict[str, Any]]], workflow_id: uuid.UUID, requester: Requester) -> dict[str, dict[str, Any]]:
    """Run independent agents concurrently. Each gets its own task row and worker-thread session."""
    if len(items) == 1:
        agent, inp = items[0]
        return {agent.id: run_agent(db, agent, workflow_id, requester, inp)}
    results: dict[str, dict[str, Any]] = {}

    def one(agent, inp):
        s = SessionLocal()
        try:
            return agent.id, run_agent(s, agent, workflow_id, requester, inp)
        finally:
            s.close()

    futures = [_dispatch_pool.submit(one, a, i) for a, i in items]
    for f in futures:
        agent_id, res = f.result()
        results[agent_id] = res
    return results
