"""Agent 20: Chief Career Intelligence Agent, implemented as a LangGraph state machine.

authorize ─► route ─► execute ─► validate ─┬─► compose ─► END
   │ (privacy denial: stop)                 ├─► correct ─► validate   (correctable errors, ≤ MAX rounds)
   └────────────────────────────────────────└─► human_review ─► END   (critical fairness/privacy findings)

Only the agents in the routing table for the request are activated. The Chief cannot override a Privacy agent
denial and has no route to Agent 21 (offer communication), which only HR events can trigger.
"""

from __future__ import annotations

import time
import uuid
from datetime import UTC, datetime
from typing import Any, Callable, TypedDict

from langgraph.graph import END, StateGraph
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.base import AgentEnvelope, AgentResult, BaseAgent, Requester
from app.core.config import get_settings
from app.models.agent import AgentExecution, AgentMessage, AgentOutput, AgentTask, AgentValidation, AgentWorkflow
from app.models.job import JobMatch
from app.orchestration.runtime import run_agent, run_parallel
from app.services.audit import record_event

CHIEF_ID = "agent_20_chief_orchestrator"
VALIDATORS = ["agent_11_evidence_verification", "agent_12_consistency_validation", "agent_13_bias_fairness", "agent_15_quality_assurance"]
PRIVACY = "agent_14_privacy_security"

ParamFn = Callable[[dict[str, Any], dict[str, Any], Session], dict[str, Any] | None]


def p_candidate(params, _results, _db):
    return {"candidate_id": params["candidate_id"]}


def p_pick(*keys: str, candidate: bool = True) -> ParamFn:
    def fn(params, _results, _db):
        out = {k: params[k] for k in keys if params.get(k) is not None}
        if candidate:
            out["candidate_id"] = params["candidate_id"]
        return out
    return fn


def p_gap_from_top_match(params, results, db):
    if params.get("job_id") or params.get("career_path"):
        return p_pick("job_id", "career_path")(params, results, db)
    m = results.get("agent_03_semantic_matching")
    if m and m["envelope"] and m["envelope"].output_data["matches"]:
        return {"candidate_id": params["candidate_id"], "job_id": m["envelope"].output_data["matches"][0]["job_id"]}
    c = results.get("agent_05_career_path")
    if c and c["envelope"] and c["envelope"].output_data["recommendations"]:
        return {"candidate_id": params["candidate_id"], "career_path": c["envelope"].output_data["recommendations"][0]["career_path"]}
    return None  # nothing to compare against: skip agent


def p_cert(params, results, db):
    c = results.get("agent_05_career_path")
    path = params.get("career_path")
    if not path and c and c["envelope"] and c["envelope"].output_data["recommendations"]:
        path = c["envelope"].output_data["recommendations"][0]["career_path"]
    return {"candidate_id": params["candidate_id"], "career_path": path}


# workflow_type -> (subject param, stages of [(agent_id, param_fn)]) ; agents in one stage run in parallel.
ROUTES: dict[str, tuple[str | None, list[list[tuple[str, ParamFn]]]]] = {
    "resume_analysis": ("candidate_id", [[("agent_01_resume_intelligence", p_pick("resume_version_id", candidate=False))]]),
    "job_discovery": ("candidate_id", [[("agent_02_job_discovery", p_pick("candidate_id", "query", "location", "remote", "limit", candidate=False))]]),
    "job_matching": ("candidate_id", [[("agent_03_semantic_matching", p_pick("job_ids", "limit"))]]),
    "skill_gap": ("candidate_id", [[("agent_04_skill_gap", p_pick("job_id", "career_path"))]]),
    "career_guidance": ("candidate_id", [[("agent_05_career_path", p_candidate)], [("agent_18_certification_intelligence", p_cert), ("agent_10_career_analytics", p_candidate)]]),
    "learning_plan": ("candidate_id", [[("agent_06_learning_roadmap", p_pick("job_id", "career_path", "weekly_hours"))]]),
    "interview_prep": ("candidate_id", [[("agent_07_interview_intelligence", p_pick("target_role", "job_id", "count"))]]),
    "application_insights": ("candidate_id", [[("agent_08_application_tracking", p_candidate)]]),
    "career_analytics": ("candidate_id", [[("agent_10_career_analytics", p_candidate)]]),
    "candidate_review": (None, [[("agent_09_recruiter_hr_intelligence", p_pick("job_id", "limit", candidate=False))]]),
    "market_report": (None, [[("agent_16_career_market_intelligence", p_pick("days", candidate=False))]]),
    "salary_insight": (None, [[("agent_17_salary_intelligence", p_pick("role", "location", "min_experience", "max_experience", candidate=False))]]),
    "certification_advice": ("candidate_id", [[("agent_18_certification_intelligence", p_pick("career_path"))]]),
    "mentor": ("candidate_id", [[("agent_19_career_mentor", p_pick("question"))]]),
    "full_career_report": ("candidate_id", [
        [("agent_03_semantic_matching", p_pick("limit")), ("agent_05_career_path", p_candidate), ("agent_08_application_tracking", p_candidate)],
        [("agent_04_skill_gap", p_gap_from_top_match), ("agent_18_certification_intelligence", p_cert)],
        [("agent_10_career_analytics", p_candidate), ("agent_19_career_mentor", p_pick("question"))],
    ]),
}
ROLE_ALLOWED = {
    "candidate_review": {"recruiter", "hr", "admin"},
    "market_report": {"candidate", "recruiter", "hr", "admin"},
    "salary_insight": {"candidate", "recruiter", "hr", "admin"},
}
DEFAULT_ROLES = {"candidate", "admin"}


class ChiefState(TypedDict, total=False):
    workflow_id: uuid.UUID
    workflow_type: str
    params: dict[str, Any]
    requester: Requester
    subject_user_id: uuid.UUID | None
    plan: list[list[str]]
    results: dict[str, dict[str, Any]]
    validation: dict[str, Any]
    rejected: dict[str, str]
    rounds: int
    status: str
    denial: list[dict[str, Any]]
    report: dict[str, Any]


class ChiefInput(BaseModel):
    workflow_type: str
    params: dict[str, Any] = {}


class ChiefOutput(BaseModel):
    workflow_id: uuid.UUID
    status: str
    report: dict[str, Any]


class ChiefOrchestratorAgent(BaseAgent):
    id, number, name, stage = CHIEF_ID, 20, "Chief Career Intelligence Agent", "chief"
    description = "Routes requests to the required agents, runs them in parallel, validates, corrects, and composes authorised reports."
    responsibilities = ["Receive user requests", "Identify relevant agents", "Route tasks", "Coordinate parallel execution", "Collect outputs", "Send results to validation agents",
                        "Review validation reports", "Request corrections", "Resolve conflicting information through evidence", "Reject unsupported outputs",
                        "Combine validated results", "Generate final reports", "Apply role-based access rules", "Maintain audit history", "Deliver authorized reports"]
    input_model, output_model = ChiefInput, ChiefOutput
    knowledge_domains, tools = ["recruitment"], ["langgraph", "agent_runtime", "validation_pipeline"]
    timeout_seconds = 300
    max_attempts = 1

    def execute(self, ctx, inp):  # used only for schema description; workflows run via run_workflow()
        raise NotImplementedError


def _agents():
    from app.agents.registry import all_agents

    return all_agents()


def _msg(db: Session, wf: uuid.UUID, recipient: str, kind: str, payload: dict[str, Any]) -> None:
    db.add(AgentMessage(workflow_id=wf, sender=CHIEF_ID, recipient=recipient, message_type=kind, payload=payload))


def build_graph(db: Session):
    settings = get_settings()
    agents = _agents()

    def authorize(state: ChiefState) -> ChiefState:
        res = run_agent(db, agents[PRIVACY], state["workflow_id"], state["requester"],
                        {"workflow_type": state["workflow_type"], "subject_user_id": state.get("subject_user_id"), "phase": "pre"}, task_type="authorize")
        env = res["envelope"]
        if env is None or not env.output_data["passed"]:
            findings = env.output_data["findings"] if env else [{"code": "privacy_agent_failed", "message": res["error"], "severity": "critical"}]
            return {"status": "denied", "denial": findings}
        return {"status": "authorized"}

    def route(state: ChiefState) -> ChiefState:
        _subject_key, stages = ROUTES[state["workflow_type"]]
        plan = [[aid for aid, _ in stage] for stage in stages]
        _msg(db, state["workflow_id"], "*", "task", {"plan": plan})
        db.commit()
        return {"plan": plan, "results": {}, "rounds": 0, "rejected": {}}

    def execute(state: ChiefState) -> ChiefState:
        _subject_key, stages = ROUTES[state["workflow_type"]]
        results = dict(state.get("results") or {})
        for stage in stages:
            items = []
            for aid, fn in stage:
                params = fn(state["params"], results, db)
                if params is None:
                    results[aid] = {"envelope": None, "output_id": None, "status": "skipped", "error": "no input available"}
                    continue
                items.append((agents[aid], params))
            if items:
                results.update(run_parallel(db, items, state["workflow_id"], state["requester"]))
        return {"results": results}

    def validate(state: ChiefState) -> ChiefState:
        envs = [r["envelope"].model_dump(mode="json") for aid, r in state["results"].items() if r["envelope"] is not None and aid not in state.get("rejected", {})]
        ids = {aid: r["output_id"] for aid, r in state["results"].items() if r["output_id"]}
        payload = {"workflow_type": state["workflow_type"], "subject_user_id": state.get("subject_user_id"), "outputs": envs, "output_ids": ids}
        vres = run_parallel(db, [(agents[v], payload) for v in VALIDATORS], state["workflow_id"], state["requester"])
        vres[PRIVACY] = run_agent(db, agents[PRIVACY], state["workflow_id"], state["requester"], {**payload, "phase": "post"}, task_type="validate")
        findings, redactions, validator_failures = [], {}, []
        for vid, r in vres.items():
            env = r["envelope"]
            if env is None:
                validator_failures.append(vid)
                continue
            out = env.output_data
            redactions.update(out.get("redactions", {}))
            for f in out["findings"]:
                findings.append({**f, "validator": vid})
            by_target: dict[str | None, list] = {}
            for f in out["findings"]:
                by_target.setdefault(f["target_agent_id"], []).append(f)
            for target, fs in (by_target.items() or [(None, [])]):
                worst = max((f["severity"] for f in fs), key=["info", "warning", "error", "critical"].index, default="info")
                db.add(AgentValidation(workflow_id=state["workflow_id"], output_id=uuid.UUID(ids[target]) if target in ids else None, validator_agent_id=vid,
                                       target_agent_id=target, passed=worst not in ("error", "critical"), severity=worst, findings=fs))
        db.commit()
        return {"validation": {"findings": findings, "redactions": redactions, "validator_failures": validator_failures}}

    def decide(state: ChiefState) -> str:
        f = state["validation"]["findings"]
        if state["validation"]["validator_failures"]:
            return "human_review"
        if any(x["severity"] == "critical" for x in f):
            return "human_review"
        errors = [x for x in f if x["severity"] == "error" and x["target_agent_id"] and x["target_agent_id"] not in state.get("rejected", {})]
        if errors:
            return "correct" if state.get("rounds", 0) < settings.max_correction_rounds else "reject"
        return "compose"

    def correct(state: ChiefState) -> ChiefState:
        targets = sorted({x["target_agent_id"] for x in state["validation"]["findings"] if x["severity"] == "error" and x["target_agent_id"]})
        results = dict(state["results"])
        for aid in targets:
            prev = results[aid]["envelope"]
            if prev is None:
                continue
            notes = [x["correction"] or x["message"] for x in state["validation"]["findings"] if x["target_agent_id"] == aid and x["severity"] == "error"]
            _msg(db, state["workflow_id"], aid, "correction_request", {"findings": notes})
            db.commit()
            results[aid] = run_agent(db, agents[aid], state["workflow_id"], state["requester"], prev.input_reference, task_type="correction")
        return {"results": results, "rounds": state.get("rounds", 0) + 1}

    def reject(state: ChiefState) -> ChiefState:
        rejected = dict(state.get("rejected", {}))
        for x in state["validation"]["findings"]:
            if x["severity"] == "error" and x["target_agent_id"]:
                rejected.setdefault(x["target_agent_id"], x["message"])
        for aid in rejected:
            oid = state["results"].get(aid, {}).get("output_id")
            if oid:
                row = db.get(AgentOutput, uuid.UUID(oid))
                row.accepted = False
        db.commit()
        return {"rejected": rejected}

    def compose(state: ChiefState) -> ChiefState:
        sections, failed = {}, {}
        redactions = state["validation"]["redactions"]
        for aid, r in state["results"].items():
            if r["envelope"] is None:
                failed[aid] = r["error"] if r["status"] != "skipped" else "skipped: " + (r["error"] or "")
                continue
            if aid in state.get("rejected", {}):
                failed[aid] = "rejected after validation: " + state["rejected"][aid]
                continue
            env = r["envelope"].model_dump(mode="json")
            if aid in redactions:
                env["output_data"] = _redact(env["output_data"], set(redactions[aid]))
            sections[aid] = env
            if r["output_id"]:
                row = db.get(AgentOutput, uuid.UUID(r["output_id"]))
                row.accepted = True
        findings = state["validation"]["findings"]
        status = "completed" if not failed and not any(f["severity"] in ("warning",) for f in findings) else "completed_with_warnings"
        if not sections:
            status = "failed"
        report = {
            "workflow_type": state["workflow_type"], "routed_agents": [a for stage in state["plan"] for a in stage],
            "sections": sections, "failed_or_rejected": failed,
            "validation_summary": {"findings": findings, "correction_rounds": state.get("rounds", 0)},
            "generated_at": datetime.now(UTC).isoformat(),
        }
        return {"report": report, "status": status}

    def human_review(state: ChiefState) -> ChiefState:
        out = compose(state)
        out["status"] = "awaiting_human_review"
        out["report"]["human_review_reason"] = [f for f in state["validation"]["findings"] if f["severity"] == "critical"] or \
            [{"message": f"validator failed: {v}"} for v in state["validation"]["validator_failures"]]
        return out

    g = StateGraph(ChiefState)
    for name, fn in [("authorize", authorize), ("route", route), ("execute", execute), ("validate", validate), ("correct", correct),
                     ("reject", reject), ("compose", compose), ("human_review", human_review)]:
        g.add_node(name, fn)
    g.set_entry_point("authorize")
    g.add_conditional_edges("authorize", lambda s: "route" if s["status"] == "authorized" else END, {"route": "route", END: END})
    g.add_edge("route", "execute")
    g.add_edge("execute", "validate")
    g.add_conditional_edges("validate", decide, {"correct": "correct", "reject": "reject", "compose": "compose", "human_review": "human_review"})
    g.add_edge("correct", "validate")
    g.add_edge("reject", "compose")
    g.add_edge("compose", END)
    g.add_edge("human_review", END)
    return g.compile()


def _redact(obj: Any, values: set[str]) -> Any:
    if isinstance(obj, str):
        for v in values:
            obj = obj.replace(v, "[redacted]")
        return obj
    if isinstance(obj, dict):
        return {k: _redact(v, values) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_redact(v, values) for v in obj]
    return obj


class WorkflowError(ValueError):
    pass


def create_workflow(db: Session, workflow_type: str, params: dict[str, Any], requester: Requester, idempotency_key: str | None = None) -> AgentWorkflow:
    if workflow_type not in ROUTES:
        raise WorkflowError(f"Unknown workflow type '{workflow_type}'. Allowed: {', '.join(sorted(ROUTES))}")
    if requester.role not in ROLE_ALLOWED.get(workflow_type, DEFAULT_ROLES):
        raise WorkflowError("Your role cannot run this workflow")
    subject_key, _ = ROUTES[workflow_type]
    if subject_key and requester.role == "candidate":
        params[subject_key] = str(requester.user_id)  # candidates always act on themselves
    if subject_key and not params.get(subject_key):
        raise WorkflowError(f"'{subject_key}' is required")
    if idempotency_key:
        existing = db.scalar(select(AgentWorkflow).where(AgentWorkflow.idempotency_key == idempotency_key))
        if existing:
            return existing
    wf = AgentWorkflow(workflow_type=workflow_type, requested_by_id=requester.user_id, subject_user_id=uuid.UUID(str(params[subject_key])) if subject_key else None,
                       idempotency_key=idempotency_key, status="pending", input_data=params)
    db.add(wf)
    db.commit()
    return wf


def run_workflow(db: Session, workflow_id: uuid.UUID, requester: Requester) -> AgentWorkflow:
    wf = db.get(AgentWorkflow, workflow_id)
    if wf.status not in ("pending",):
        return wf
    wf.status, wf.started_at = "running", datetime.now(UTC)
    chief_task = AgentTask(workflow_id=wf.id, agent_id=CHIEF_ID, task_type="orchestrate", input_data=wf.input_data, status="running", max_attempts=1, timeout_seconds=300, attempts=1)
    db.add(chief_task)
    db.commit()
    execution = AgentExecution(task_id=chief_task.id, agent_id=CHIEF_ID, attempt=1, status="running", started_at=datetime.now(UTC))
    db.add(execution)
    db.commit()
    t0 = time.perf_counter()
    graph = build_graph(db)
    try:
        final = graph.invoke({"workflow_id": wf.id, "workflow_type": wf.workflow_type, "params": dict(wf.input_data), "requester": requester,
                              "subject_user_id": wf.subject_user_id})
    except Exception as exc:
        db.rollback()
        wf = db.get(AgentWorkflow, workflow_id)
        wf.status, wf.finished_at = "failed", datetime.now(UTC)
        wf.final_report = {"error": f"{type(exc).__name__}: orchestration failed"}
        chief_task.status = execution.status = "failed"
        db.commit()
        raise
    wf = db.get(AgentWorkflow, workflow_id)
    if final.get("status") == "denied":
        wf.status = "denied"
        wf.final_report = {"denied": final.get("denial", [])}
    else:
        wf.status = final["status"]
        wf.final_report = final["report"]
        wf.correction_rounds = final.get("rounds", 0)
    wf.routed_agents = [a for stage in final.get("plan", []) for a in stage]
    wf.finished_at = datetime.now(UTC)
    duration = (time.perf_counter() - t0) * 1000
    chief_task.status = "succeeded" if wf.status not in ("failed",) else "failed"
    execution.status, execution.finished_at, execution.duration_ms = chief_task.status, datetime.now(UTC), duration
    db.flush()
    env = AgentEnvelope(agent_id=CHIEF_ID, agent_name="Chief Career Intelligence Agent", task_id=chief_task.id, workflow_id=wf.id,
                        execution_status="succeeded" if chief_task.status == "succeeded" else "failed", input_reference={"workflow_type": wf.workflow_type, **wf.input_data},
                        output_data={"status": wf.status, "routed_agents": wf.routed_agents}, evidence_sources=[], confidence_score=1.0 if wf.status == "completed" else 0.7,
                        warnings=[], processing_timestamp=datetime.now(UTC), execution_duration=round(duration, 2))
    db.add(AgentOutput(execution_id=execution.id, task_id=chief_task.id, workflow_id=wf.id, agent_id=CHIEF_ID, envelope=env.model_dump(mode="json"), confidence_score=env.confidence_score, accepted=True))
    _msg(db, wf.id, "requester", "report", {"status": wf.status})
    record_event(db, "agents.workflow_" + wf.status, user_id=requester.user_id, details={"workflow_id": str(wf.id), "type": wf.workflow_type})
    db.commit()
    return wf


def requester_for(user) -> Requester:
    company_id = user.staff_profile.company_id if getattr(user, "staff_profile", None) else None
    return Requester(user_id=user.id, role=user.role.value, company_id=company_id)


def run_now(db: Session, user, workflow_type: str, params: dict[str, Any], idempotency_key: str | None = None) -> AgentWorkflow:
    req = requester_for(user)
    wf = create_workflow(db, workflow_type, params, req, idempotency_key)
    return run_workflow(db, wf.id, req)
