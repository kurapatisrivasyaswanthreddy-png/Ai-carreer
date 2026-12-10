from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.api import serializers
from app.models.user import User
from app.orchestration.chief import WorkflowError, run_now


def run_agent_workflow(db: Session, user: User, workflow_type: str, params: dict[str, Any], agent_id: str) -> dict[str, Any]:
    """Run a Chief workflow and return the validated output of `agent_id` plus workflow metadata."""
    try:
        wf = run_now(db, user, workflow_type, params)
    except WorkflowError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from None
    if wf.status == "denied":
        raise HTTPException(status.HTTP_403_FORBIDDEN, {"message": "Request denied by the Privacy and Security Agent", "findings": wf.final_report.get("denied", [])})
    report = wf.final_report or {}
    section = report.get("sections", {}).get(agent_id)
    if section is None:
        reason = report.get("failed_or_rejected", {}).get(agent_id, "the agent produced no output")
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, reason)
    findings = [f for f in report.get("validation_summary", {}).get("findings", []) if f.get("target_agent_id") in (agent_id, None) and f["severity"] != "info"]
    return {
        "result": section["output_data"],
        "warnings": section["warnings"],
        "evidence": section["evidence_sources"],
        "confidence": section["confidence_score"],
        "validation": findings,
        "workflow": {k: v for k, v in serializers.workflow(wf).items() if k != "report"},
    }
