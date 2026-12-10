import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.agents.registry import all_agents
from app.api import serializers
from app.api.deps import AdminUser, CurrentUser, DbSession, Page
from app.models.agent import Agent, AgentError, AgentExecution, AgentMessage, AgentMetric, AgentOutput, AgentTask, AgentValidation, AgentWorkflow
from app.models.user import UserRole
from app.orchestration.chief import ROUTES, WorkflowError, create_workflow, requester_for, run_workflow
from app.schemas.api import WorkflowRun

router = APIRouter(prefix="/agents", tags=["agents"])


@router.post("/workflows/run")
def run(body: WorkflowRun, user: CurrentUser, db: DbSession):
    req = requester_for(user)
    try:
        wf = create_workflow(db, body.workflow_type, dict(body.params), req, body.idempotency_key)
    except WorkflowError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from None
    if body.run_async:
        from app.orchestration.celery_app import run_workflow_task

        run_workflow_task.delay(str(wf.id), {"user_id": str(req.user_id), "role": req.role, "company_id": str(req.company_id) if req.company_id else None})
        db.refresh(wf)
        return serializers.workflow(wf)
    return serializers.workflow(run_workflow(db, wf.id, req))


@router.get("/workflows")
def list_workflows(user: CurrentUser, db: DbSession, page: Page, workflow_type: str | None = None, status_filter: str | None = None):
    stmt = select(AgentWorkflow)
    if user.role != UserRole.ADMIN:
        stmt = stmt.where(AgentWorkflow.requested_by_id == user.id)
    if workflow_type:
        stmt = stmt.where(AgentWorkflow.workflow_type == workflow_type)
    if status_filter:
        stmt = stmt.where(AgentWorkflow.status == status_filter)
    rows = db.scalars(stmt.order_by(AgentWorkflow.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{k: v for k, v in serializers.workflow(w).items() if k != "report"} for w in rows]


@router.get("/workflows/types")
def workflow_types(_user: CurrentUser):
    return [{"workflow_type": t, "stages": [[a for a, _ in st] for st in stages]} for t, (_s, stages) in ROUTES.items()]


@router.get("/workflows/{workflow_id}")
def get_workflow(workflow_id: uuid.UUID, user: CurrentUser, db: DbSession):
    wf = db.get(AgentWorkflow, workflow_id)
    if wf is None or (user.role != UserRole.ADMIN and wf.requested_by_id != user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Workflow not found")
    out = serializers.workflow(wf)
    if user.role == UserRole.ADMIN:
        out["messages"] = [{"sender": m.sender, "recipient": m.recipient, "type": m.message_type, "payload": m.payload, "at": m.created_at.isoformat()}
                           for m in db.scalars(select(AgentMessage).where(AgentMessage.workflow_id == wf.id).order_by(AgentMessage.created_at))]
        out["validations"] = [{"validator": v.validator_agent_id, "target": v.target_agent_id, "passed": v.passed, "severity": v.severity, "findings": v.findings}
                              for v in db.scalars(select(AgentValidation).where(AgentValidation.workflow_id == wf.id))]
    return out


@router.get("")
def list_agents(_user: AdminUser, db: DbSession):
    rows = {a.id: a for a in db.scalars(select(Agent))}
    stats = {aid: (n, ok, avg) for aid, n, ok, avg in db.execute(
        select(AgentExecution.agent_id, func.count(), func.count().filter(AgentExecution.status == "succeeded"), func.avg(AgentExecution.duration_ms)).group_by(AgentExecution.agent_id)).all()}
    out = []
    for agent in sorted(all_agents().values(), key=lambda a: a.number):
        row = rows.get(agent.id)
        n, ok, avg = stats.get(agent.id, (0, 0, None))
        out.append({**{k: v for k, v in agent.describe().items() if k not in ("input_schema", "output_schema")},
                    "status": row.status.value if row else "not_configured", "status_reason": row.status_reason if row else "agent not synced",
                    "instruction_path": row.instruction_path if row else None, "instruction_sha256": row.instruction_sha256 if row else None,
                    "executions": n, "success_rate": round(ok / n, 4) if n else None, "avg_duration_ms": round(avg, 1) if avg else None})
    return out


@router.get("/{agent_id}/schema")
def agent_schema(agent_id: str, _user: AdminUser):
    agent = all_agents().get(agent_id)
    if agent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Agent not found")
    return agent.describe()


@router.get("/tasks")
def tasks(_user: AdminUser, db: DbSession, page: Page, agent_id: str | None = None, workflow_id: uuid.UUID | None = None):
    stmt = select(AgentTask)
    if agent_id:
        stmt = stmt.where(AgentTask.agent_id == agent_id)
    if workflow_id:
        stmt = stmt.where(AgentTask.workflow_id == workflow_id)
    rows = db.scalars(stmt.order_by(AgentTask.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{"id": str(t.id), "workflow_id": str(t.workflow_id), "agent_id": t.agent_id, "task_type": t.task_type, "status": t.status, "attempts": t.attempts,
             "created_at": t.created_at.isoformat()} for t in rows]


@router.get("/executions")
def executions(_user: AdminUser, db: DbSession, page: Page, agent_id: str | None = None):
    stmt = select(AgentExecution)
    if agent_id:
        stmt = stmt.where(AgentExecution.agent_id == agent_id)
    rows = db.scalars(stmt.order_by(AgentExecution.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{"id": str(e.id), "task_id": str(e.task_id), "agent_id": e.agent_id, "attempt": e.attempt, "status": e.status, "duration_ms": e.duration_ms,
             "started_at": e.started_at.isoformat()} for e in rows]


@router.get("/errors")
def errors(_user: AdminUser, db: DbSession, page: Page):
    rows = db.scalars(select(AgentError).order_by(AgentError.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    return [{"id": str(e.id), "agent_id": e.agent_id, "error_type": e.error_type, "message": e.message, "retryable": e.retryable, "at": e.created_at.isoformat()} for e in rows]


@router.get("/metrics")
def metrics(_user: AdminUser, db: DbSession, days: int = 14):
    since = datetime.now(UTC) - timedelta(days=days)
    per_agent = db.execute(select(AgentExecution.agent_id, func.count(), func.count().filter(AgentExecution.status == "succeeded"), func.avg(AgentExecution.duration_ms),
                                  func.percentile_cont(0.95).within_group(AgentExecution.duration_ms))
                           .where(AgentExecution.created_at >= since).group_by(AgentExecution.agent_id)).all()
    daily = db.execute(select(func.date_trunc("day", AgentExecution.created_at).label("d"), func.count(), func.count().filter(AgentExecution.status != "succeeded"))
                       .where(AgentExecution.created_at >= since).group_by("d").order_by("d")).all()
    wf = db.execute(select(AgentWorkflow.status, func.count()).where(AgentWorkflow.created_at >= since).group_by(AgentWorkflow.status)).all()
    conf = dict(db.execute(select(AgentOutput.agent_id, func.avg(AgentOutput.confidence_score)).where(AgentOutput.created_at >= since).group_by(AgentOutput.agent_id)).all())
    return {
        "window_days": days,
        "agents": [{"agent_id": a, "executions": n, "success_rate": round(ok / n, 4) if n else None, "avg_duration_ms": round(avg or 0, 1), "p95_duration_ms": round(p95 or 0, 1),
                    "avg_confidence": round(conf.get(a, 0) or 0, 3)} for a, n, ok, avg, p95 in per_agent],
        "daily": [{"date": d.date().isoformat(), "executions": n, "failures": f} for d, n, f in daily],
        "workflows": {s: n for s, n in wf},
    }
