"""Stage 2: five validation agents that check other agents' envelopes before results reach a user."""

from __future__ import annotations

import re
import uuid
from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy import select, text

from app.agents.base import AgentContext, AgentResult, BaseAgent
from app.ai.fairness import scan_input_fields, scan_text
from app.models.application import Application
from app.models.job import Job
from app.models.user import CandidateConsent

_TABLES = {"resume_versions", "jobs", "learning_roadmaps", "interview_sessions", "users"}
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# Knowledge excerpts, candidate-authored resume content and fixed notices are not AI claims about a person.
_SKIP_FAIRNESS_KEYS = {"parsed", "guidance", "preparation_tips", "disclaimer", "notes", "sources"}
PHONE_RE = re.compile(r"\+?\d[\d\s().-]{8,}\d")


class ValidationInput(BaseModel):
    workflow_type: str
    subject_user_id: uuid.UUID | None = None
    outputs: list[dict[str, Any]] = Field(default_factory=list)  # AgentEnvelope dicts
    output_ids: dict[str, str] = Field(default_factory=dict)       # agent_id -> agent_outputs.id


class Finding(BaseModel):
    target_agent_id: str | None
    severity: str  # info|warning|error|critical
    code: str
    message: str
    correction: str | None = None  # instruction for the target agent when a fix is possible


class ValidationOutput(BaseModel):
    passed: bool
    findings: list[Finding]
    checked_outputs: int
    redactions: dict[str, list[str]] = Field(default_factory=dict)


def _strings(obj: Any) -> list[str]:
    out: list[str] = []
    if isinstance(obj, str):
        out.append(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            out.extend(_strings(v))
    elif isinstance(obj, list):
        for v in obj:
            out.extend(_strings(v))
    return out


def _result(findings: list[Finding], n: int, **extra) -> AgentResult:
    passed = not any(f.severity in ("error", "critical") for f in findings)
    return AgentResult(ValidationOutput(passed=passed, findings=findings, checked_outputs=n, **extra), 1.0 if passed else 0.9)


# ---------------- Agent 11 ----------------
class EvidenceVerificationAgent(BaseAgent):
    id, number, name, stage = "agent_11_evidence_verification", 11, "Evidence Verification Agent", "validation"
    description = "Verifies that outputs cite evidence, that cited records exist, and that claimed skills appear in the source resume."
    responsibilities = ["Verify claims against actual records", "Check source reliability", "Verify job information", "Detect unsupported statements", "Flag missing evidence"]
    input_model, output_model = ValidationInput, ValidationOutput
    knowledge_domains, tools = ["jobs", "recruitment"], ["record_lookup", "resume_text_search"]

    def execute(self, ctx, inp):
        findings: list[Finding] = []
        for env in inp.outputs:
            aid = env["agent_id"]
            ev = env.get("evidence_sources", [])
            if not ev:
                findings.append(Finding(target_agent_id=aid, severity="error", code="no_evidence", message="Output has no evidence sources", correction="Cite the records used"))
                continue
            for e in ev:
                if e["kind"] != "db_record":
                    continue
                table, _, rid = e["ref"].partition(":")
                if table in _TABLES and re.fullmatch(r"[0-9a-f-]{36}", rid):
                    exists = ctx.db.execute(text(f"SELECT 1 FROM {table} WHERE id = CAST(:id AS uuid)"), {"id": rid}).scalar()
                    if not exists:
                        findings.append(Finding(target_agent_id=aid, severity="error", code="missing_record", message=f"Cited record {e['ref']} does not exist"))
            # Resume agent: every extracted skill must be found in the resume text (or be a candidate correction).
            if aid == "agent_01_resume_intelligence":
                from app.models.resume import ResumeVersion

                rv = ctx.db.get(ResumeVersion, uuid.UUID(env["output_data"]["resume_version_id"]))
                raw = (rv.raw_text or "").lower() if rv else ""
                for s in env["output_data"]["parsed"].get("skills", []):
                    if "candidate" in s.get("sections", []):
                        continue
                    snippet = (s.get("evidence") or "").lower()[:30]
                    if snippet and snippet not in " ".join(raw.split()) and snippet not in raw:
                        findings.append(Finding(target_agent_id=aid, severity="warning", code="unsupported_skill", message=f"Evidence for skill {s['name']} not found verbatim in resume text"))
            # Discovery: unverified or flagged sources are surfaced, not hidden.
            if aid == "agent_02_job_discovery":
                for j in env["output_data"].get("jobs", []):
                    if j["verification_status"] != "verified":
                        findings.append(Finding(target_agent_id=aid, severity="info", code="unverified_job", message=f"Job {j['job_id']} is {j['verification_status']} (source {j['source']})"))
            if aid == "agent_09_recruiter_hr_intelligence":
                for c in env["output_data"].get("candidates", []):
                    if c.get("match") and not c.get("evidence") and c["match"]["skill_coverage"] > 0:
                        findings.append(Finding(target_agent_id=aid, severity="warning", code="summary_without_excerpt", message=f"Summary for {c['application_id']} has no resume excerpts"))
        return _result(findings, len(inp.outputs))


# ---------------- Agent 12 ----------------
class ConsistencyValidationAgent(BaseAgent):
    id, number, name, stage = "agent_12_consistency_validation", 12, "Consistency and Cross-Validation Agent", "validation"
    description = "Re-computes scores from their components, detects contradictions between agents and duplicate entries."
    responsibilities = ["Compare agent outputs", "Detect contradictory recommendations", "Verify score calculations", "Identify duplicate information", "Request correction when necessary"]
    input_model, output_model = ValidationInput, ValidationOutput
    tools = ["formula_checker", "cross_reference"]

    def execute(self, ctx, inp):
        from app.ai.matching import WEIGHTS

        findings: list[Finding] = []
        by_agent = {e["agent_id"]: e for e in inp.outputs}
        m = by_agent.get("agent_03_semantic_matching")
        if m:
            seen = set()
            for row in m["output_data"]["matches"]:
                expected = round(100 * sum(WEIGHTS[k] * row[k] for k in WEIGHTS), 1)
                if abs(expected - row["final_score"]) > 0.15:
                    findings.append(Finding(target_agent_id=m["agent_id"], severity="error", code="score_mismatch",
                                            message=f"Job {row['job_id']}: final {row['final_score']} != recomputed {expected}", correction="Recompute final score from components"))
                for k in WEIGHTS:
                    if not 0 <= row[k] <= 1:
                        findings.append(Finding(target_agent_id=m["agent_id"], severity="error", code="out_of_range", message=f"{k}={row[k]} outside 0..1"))
                if row["job_id"] in seen:
                    findings.append(Finding(target_agent_id=m["agent_id"], severity="warning", code="duplicate", message=f"Job {row['job_id']} listed twice"))
                seen.add(row["job_id"])
            ranks = [r["final_score"] for r in m["output_data"]["matches"]]
            if ranks != sorted(ranks, reverse=True):
                findings.append(Finding(target_agent_id=m["agent_id"], severity="error", code="ranking_order", message="Matches are not ordered by score", correction="Sort matches by final_score"))
        g = by_agent.get("agent_04_skill_gap")
        if g:
            od = g["output_data"]
            sets = [set(od["matching"]), set(od["partial"]), set(od["missing"])]
            if sets[0] & sets[2] or sets[0] & sets[1] or sets[1] & sets[2]:
                findings.append(Finding(target_agent_id=g["agent_id"], severity="error", code="contradiction", message="A skill is classified in two gap categories"))
            if m and od["target"].get("type") == "job":
                row = next((r for r in m["output_data"]["matches"] if r["job_id"] == od["target"].get("id")), None)
                if row:
                    m_missing = set(row["explanation"]["skills"].get("missing", []))
                    if m_missing & sets[0]:
                        findings.append(Finding(target_agent_id=g["agent_id"], severity="warning", code="cross_agent_contradiction",
                                                message=f"Matching marks {sorted(m_missing & sets[0])} missing; gap analysis marks them matching"))
        c = by_agent.get("agent_05_career_path")
        if c:
            scores = [r["fit_score"] for r in c["output_data"]["recommendations"]]
            if scores != sorted(scores, reverse=True):
                findings.append(Finding(target_agent_id=c["agent_id"], severity="error", code="ranking_order", message="Career recommendations not ordered by fit"))
            names = [r["career_path"] for r in c["output_data"]["recommendations"]]
            if len(names) != len(set(names)):
                findings.append(Finding(target_agent_id=c["agent_id"], severity="warning", code="duplicate", message="Duplicate career paths"))
        a = by_agent.get("agent_10_career_analytics")
        if a:
            r = a["output_data"]["readiness"]
            if abs(sum(x["contribution"] for x in r["components"]) - r["score"]) > 0.6:
                findings.append(Finding(target_agent_id=a["agent_id"], severity="error", code="score_mismatch", message="Readiness components do not sum to the score"))
        return _result(findings, len(inp.outputs))


# ---------------- Agent 13 ----------------
class BiasFairnessAgent(BaseAgent):
    id, number, name, stage = "agent_13_bias_fairness", 13, "Bias and Fairness Agent", "validation"
    description = "Detects discriminatory criteria and protected characteristics in inputs and outputs; escalates to humans."
    responsibilities = ["Detect potentially discriminatory criteria", "Test fairness of recommendations", "Identify biased assessment patterns", "Prevent protected characteristics from influencing job matching", "Escalate concerns for human review"]
    input_model, output_model = ValidationInput, ValidationOutput
    knowledge_domains, tools = ["recruitment"], ["protected_term_scanner", "disparity_metrics"]

    def execute(self, ctx, inp):
        findings: list[Finding] = []
        for env in inp.outputs:
            aid = env["agent_id"]
            fields = scan_input_fields(env.get("input_reference", {}))
            if fields:
                findings.append(Finding(target_agent_id=aid, severity="critical", code="protected_input", message=f"Protected attributes in agent input: {fields}"))
            texts = _strings({k: v for k, v in env["output_data"].items() if k not in _SKIP_FAIRNESS_KEYS})
            for t in texts:
                for f in scan_text(t):
                    # Job texts surfaced by discovery are flagged as warnings (the listing itself is flagged for HR review).
                    sev = "warning" if aid in ("agent_02_job_discovery", "agent_03_semantic_matching") else "critical"
                    findings.append(Finding(target_agent_id=aid, severity=sev, code=f"protected_{f['category']}", message=f"Possible protected-characteristic reference: '{f['match']}'"))
            if aid == "agent_09_recruiter_hr_intelligence":
                findings.append(Finding(target_agent_id=aid, severity="info", code="human_decision_required", message="Recruiter output is advisory; selection requires human HR approval"))
        return _result(findings, len(inp.outputs))


# ---------------- Agent 14 ----------------
class PrivacyInput(ValidationInput):
    phase: str = "post"  # "pre" = authorise the request; "post" = check outputs


class PrivacySecurityAgent(BaseAgent):
    id, number, name, stage = "agent_14_privacy_security", 14, "Privacy and Security Agent", "validation"
    description = "Verifies permissions and consent before work starts and redacts personal data the requester may not see."
    responsibilities = ["Verify permissions", "Check consent", "Protect personal information", "Enforce access control", "Prevent unauthorized disclosure", "Record security events"]
    input_model, output_model = PrivacyInput, ValidationOutput
    knowledge_domains, tools = ["recruitment"], ["rbac", "consent_registry", "pii_redactor", "audit_log"]

    def _consent(self, ctx, user_id: uuid.UUID, kind: str) -> bool | None:
        c = ctx.db.scalar(select(CandidateConsent).where(CandidateConsent.user_id == user_id, CandidateConsent.consent_type == kind))
        return None if c is None else c.granted

    def execute(self, ctx, inp):
        from app.services.audit import record_event

        req = ctx.requester
        findings: list[Finding] = []
        redactions: dict[str, list[str]] = {}
        subject = inp.subject_user_id
        if inp.phase == "pre":
            if subject is not None:
                is_self = req.user_id == subject
                if req.role == "candidate" and not is_self:
                    findings.append(Finding(target_agent_id=None, severity="critical", code="access_denied", message="Candidates may only access their own data"))
                if req.role in ("recruiter", "hr") and not is_self:
                    applied = ctx.db.scalar(select(Application.id).join(Job, Job.id == Application.job_id)
                                            .where(Application.candidate_id == subject, Job.company_id == req.company_id).limit(1))
                    if applied is None and not self._consent(ctx, subject, "profile_visible_to_recruiters"):
                        findings.append(Finding(target_agent_id=None, severity="critical", code="access_denied", message="Candidate has not applied to your company or consented to recruiter visibility"))
                if self._consent(ctx, subject, "ai_processing") is False:
                    findings.append(Finding(target_agent_id=None, severity="critical", code="consent_revoked", message="The candidate has withdrawn consent for AI processing"))
            if any(f.severity == "critical" for f in findings):
                # Committed by the runtime together with the execution record.
                record_event(ctx.db, "privacy.denied", user_id=req.user_id, details={"workflow_id": str(ctx.workflow_id), "subject": str(subject) if subject else None, "codes": [f.code for f in findings]})
            return _result(findings, 0)

        for env in inp.outputs:
            if req.role in ("recruiter", "hr"):
                strings = _strings(env["output_data"])
                emails = sorted({m for s in strings for m in EMAIL_RE.findall(s)})
                phones = sorted({m.strip() for s in strings for m in PHONE_RE.findall(s) if sum(ch.isdigit() for ch in m) >= 10})
                if emails or phones:
                    redactions[env["agent_id"]] = emails + phones
                    findings.append(Finding(target_agent_id=env["agent_id"], severity="warning", code="pii_redacted", message=f"{len(emails) + len(phones)} contact details redacted for staff view"))
            for s in _strings(env["output_data"]):
                if re.search(r"(?i)(password|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}", s):
                    findings.append(Finding(target_agent_id=env["agent_id"], severity="critical", code="secret_leak", message="Output appears to contain a credential"))
        return _result(findings, len(inp.outputs), redactions=redactions)


# ---------------- Agent 15 ----------------
class QualityAssuranceAgent(BaseAgent):
    id, number, name, stage = "agent_15_quality_assurance", 15, "Quality Assurance Agent", "validation"
    description = "Validates output schemas and completeness and approves outputs meeting quality thresholds."
    responsibilities = ["Validate output schemas", "Check completeness", "Evaluate report quality", "Identify missing information", "Approve outputs meeting defined standards", "Request corrections"]
    input_model, output_model = ValidationInput, ValidationOutput
    tools = ["schema_validator"]
    MIN_CONFIDENCE = 0.4

    def execute(self, ctx, inp):
        from app.agents.base import AgentEnvelope
        from app.agents.registry import get_agent

        findings: list[Finding] = []
        for env in inp.outputs:
            aid = env["agent_id"]
            try:
                AgentEnvelope.model_validate(env)
                agent = get_agent(aid)
                agent.output_model.model_validate(env["output_data"])
            except Exception as exc:
                findings.append(Finding(target_agent_id=aid, severity="error", code="schema_invalid", message=str(exc)[:300], correction="Return data matching the output schema"))
                continue
            for field in agent.required_output_fields:
                if env["output_data"].get(field) in (None, "", [], {}):
                    findings.append(Finding(target_agent_id=aid, severity="error", code="incomplete", message=f"Required field '{field}' is empty"))
            if env["confidence_score"] < self.MIN_CONFIDENCE:
                findings.append(Finding(target_agent_id=aid, severity="warning", code="low_confidence", message=f"Confidence {env['confidence_score']} below {self.MIN_CONFIDENCE}"))
        return _result(findings, len(inp.outputs))


VALIDATION_AGENTS = [EvidenceVerificationAgent, ConsistencyValidationAgent, BiasFairnessAgent, PrivacySecurityAgent, QualityAssuranceAgent]
