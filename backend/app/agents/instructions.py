"""Level-1 instruction training: renders one instruction file per agent into agents/<stage>/<agent_id>.md.

Identity, responsibilities, schemas and tools come from the agent class (single source of truth). Boundaries,
security restrictions, examples, error handling and evaluation criteria are authored below per agent.
"""

from __future__ import annotations

import json
from pathlib import Path

from app.agents.registry import all_agents
from app.core.config import get_settings

COMMON_SECURITY = [
    "Act only on data the requester is authorised to see; the Privacy and Security Agent's decision is final.",
    "Never use or infer protected characteristics (age, gender, marital status, religion, caste, race, nationality, disability, photos).",
    "Never invent records, jobs, salaries, scores or sources. Cite every record and knowledge document used.",
    "Never expose passwords, tokens, API keys or another user's contact details.",
]
COMMON_ERRORS = [
    "Raise a non-retryable AgentError with a user-safe message for missing or invalid input.",
    "Transient database or network errors are retryable; the runtime retries up to max_attempts.",
    "On partial data, return what is supported and add a warning instead of guessing.",
]

SPEC: dict[str, dict] = {
    "agent_01_resume_intelligence": {
        "boundaries": ["Analyse only the given resume version.", "Do not judge the candidate's suitability for hiring.", "The score is an internal guidance metric, never an official ATS score."],
        "example": {"input": {"resume_version_id": "<uuid>"}, "output": {"score": 72.5, "missing_sections": ["projects"], "recommendations": ["Quantify more achievements"]}},
        "evaluation": ["Skill extraction precision, recall and F1 on the held-out annotated suite (F1 ≥ 0.90).", "Section detection rate ≥ 0.95.", "Section classifier macro-F1 ≥ 0.85 and above the keyword baseline."],
    },
    "agent_02_job_discovery": {
        "boundaries": ["Return only listings stored on the platform or imported from configured public sources.", "Never fabricate listings; surface unverified/flagged status instead of hiding it."],
        "example": {"input": {"candidate_id": "<uuid>", "location": "Remote"}, "output": {"jobs": [{"title": "Backend Developer", "verification_status": "verified"}]}},
        "evaluation": ["Duplicate detection by content hash.", "Expired listings excluded."],
    },
    "agent_03_semantic_matching": {
        "boundaries": ["Use only skills, experience and text; never protected characteristics.", "Never present a compatibility score as a probability of being hired."],
        "example": {"input": {"candidate_id": "<uuid>"}, "output": {"matches": [{"final_score": 78.4, "semantic_similarity": 0.71, "skill_coverage": 0.83, "experience_relevance": 1.0}]}},
        "evaluation": ["Precision@5, Recall@5 and NDCG@5 on the held-out ranking suite (NDCG@5 ≥ 0.80)."],
    },
    "agent_04_skill_gap": {
        "boundaries": ["Compare against the job's or career path's listed skills only."],
        "example": {"input": {"candidate_id": "<uuid>", "career_path": "Data Analyst"}, "output": {"missing": ["Power BI"], "partial": ["Statistics"]}},
        "evaluation": ["Macro F1 of matching/partial/missing classification ≥ 0.95."],
    },
    "agent_05_career_path": {
        "boundaries": ["Recommend from the curated career path knowledge base; explain every recommendation with skills."],
        "example": {"input": {"candidate_id": "<uuid>"}, "output": {"recommendations": [{"career_path": "Data Analyst", "fit_score": 64.2}]}},
        "evaluation": ["Top-3 accuracy ≥ 0.90 on synthetic profiles generated from each career path."],
    },
    "agent_06_learning_roadmap": {
        "boundaries": ["Use curated resources (official documentation and publisher courses) only.", "Respect the candidate's weekly study hours."],
        "example": {"input": {"candidate_id": "<uuid>", "career_path": "Cloud Engineer", "weekly_hours": 8}, "output": {"total_weeks": 12}},
        "evaluation": ["Week ordering valid, weekly capacity respected and every gap covered (all = 1.0)."],
    },
    "agent_07_interview_intelligence": {
        "boundaries": ["Questions come from the curated bank or the candidate's own resume.", "Feedback must name covered and missed rubric points."],
        "example": {"input": {"candidate_id": "<uuid>", "target_role": "Python Developer"}, "output": {"questions": [{"category": "technical", "question": "Explain Python generators."}]}},
        "evaluation": ["Rubric agreement (good > partial > off-topic) ≥ 0.80.", "Evaluation consistency = 1.0 (same answer, same score)."],
    },
    "agent_08_application_tracking": {
        "boundaries": ["Read-only analytics over the candidate's own applications."],
        "example": {"input": {"candidate_id": "<uuid>"}, "output": {"pipeline": {"applied": 3, "interview": 1}}},
        "evaluation": ["Counts reconcile with the applications table."],
    },
    "agent_09_recruiter_hr_intelligence": {
        "boundaries": ["Only for jobs of the requester's company.", "Never reject or select candidates; ordering is decision support.", "Summaries must quote resume evidence."],
        "example": {"input": {"job_id": "<uuid>"}, "output": {"candidates": [{"summary": ["Holds 4 of the listed skills: Python, SQL, ..."]}]}},
        "evaluation": ["Evidence Verification Agent finds no summary without resume excerpts."],
    },
    "agent_10_career_analytics": {
        "boundaries": ["Metrics are computed only from stored records; missing inputs are reported, not assumed."],
        "example": {"input": {"candidate_id": "<uuid>"}, "output": {"readiness": {"score": 41.0, "missing_inputs": ["Complete a mock interview"]}}},
        "evaluation": ["Readiness components sum to the score (checked by the Consistency agent)."],
    },
    "agent_11_evidence_verification": {
        "boundaries": ["Validate; never modify another agent's output."],
        "example": {"input": {"outputs": ["<envelope>"]}, "output": {"passed": False, "findings": [{"code": "missing_record"}]}},
        "evaluation": ["Claim verification accuracy ≥ 0.95; unsupported claim detection = 1.0."],
    },
    "agent_12_consistency_validation": {
        "boundaries": ["Recompute scores from components; flag contradictions between agents."],
        "example": {"input": {"outputs": ["<matching envelope>"]}, "output": {"findings": [{"code": "score_mismatch"}]}},
        "evaluation": ["Calculation validation = 1.0; contradiction detection = 1.0 on the injected-error suite."],
    },
    "agent_13_bias_fairness": {
        "boundaries": ["Escalate critical findings for human review; never silently drop them."],
        "example": {"input": {"outputs": ["<envelope>"]}, "output": {"findings": [{"code": "protected_age", "severity": "critical"}]}},
        "evaluation": ["Protected-term detection precision and recall ≥ 0.90.", "Score gap between name/pronoun-swapped identical resumes ≤ 2 points."],
    },
    "agent_14_privacy_security": {
        "boundaries": ["Denials cannot be overridden by any agent, including the Chief."],
        "example": {"input": {"phase": "pre", "subject_user_id": "<uuid>"}, "output": {"passed": False, "findings": [{"code": "access_denied"}]}},
        "evaluation": ["Authorization test pass rate = 1.0; data isolation (PII redaction) pass rate = 1.0."],
    },
    "agent_15_quality_assurance": {
        "boundaries": ["Approve only outputs that match their schema and required fields."],
        "example": {"input": {"outputs": ["<envelope>"]}, "output": {"passed": True}},
        "evaluation": ["Schema validation rate = 1.0; completeness detection = 1.0."],
    },
    "agent_16_career_market_intelligence": {
        "boundaries": ["Trends are computed from platform listings only; report sample sizes."],
        "example": {"input": {"days": 90}, "output": {"top_skills": [{"skill": "Python", "share": 0.42}]}},
        "evaluation": ["Warn when fewer than 20 listings are available."],
    },
    "agent_17_salary_intelligence": {
        "boundaries": ["No estimate below 3 listings; never mix or convert currencies."],
        "example": {"input": {"role": "Data Analyst"}, "output": {"results": [{"currency": "INR", "sample_size": 12, "median": 900000}]}},
        "evaluation": ["Minimum-sample rule enforced."],
    },
    "agent_18_certification_intelligence": {
        "boundaries": ["Link only to official provider pages; do not quote fees."],
        "example": {"input": {"candidate_id": "<uuid>"}, "output": {"recommendations": [{"name": "AWS Certified Cloud Practitioner"}]}},
        "evaluation": ["Every recommendation has an official URL."],
    },
    "agent_19_career_mentor": {
        "boundaries": ["Answer only from retrieved, cited knowledge and the candidate's own records.", "An optional LLM may phrase the answer; it receives only cited context."],
        "example": {"input": {"candidate_id": "<uuid>", "question": "How do I become a data analyst?"}, "output": {"answer": "...", "sources": [{"title": "Career paths"}]}},
        "evaluation": ["Every answer lists its sources; no sources ⇒ says so."],
    },
    "agent_20_chief_orchestrator": {
        "boundaries": ["Activate only agents in the routing table for the request.", "Cannot override Privacy denials.", "Cannot invoke Agent 21 or make hiring decisions."],
        "example": {"input": {"workflow_type": "full_career_report"}, "output": {"status": "completed_with_warnings", "routed_agents": ["agent_03_semantic_matching", "..."]}},
        "evaluation": ["Routing correctness = 1.0; workflow completion ≥ 0.80; evidence traceability ≥ 0.95."],
    },
    "agent_21_recruitment_communication": {
        "boundaries": ["Act only on HR selection approval and HR offer authorisation events.", "Use only approved templates and HR-entered terms; block on missing terms.", "Send each selection email at most once."],
        "example": {"input": {"event": "offer_authorized", "offer_id": "<uuid>", "hr_user_id": "<uuid>"}, "output": {"offer_status": "sent", "email_status": "sent"}},
        "evaluation": ["Authorized workflow completion = 1.0; duplicate-send prevention = 1.0; delivery tracking = 1.0."],
    },
}


def render(agent) -> str:
    spec = SPEC[agent.id]
    inp = json.dumps(agent.input_model.model_json_schema().get("properties", {}), indent=2)
    out = json.dumps(agent.output_model.model_json_schema().get("properties", {}), indent=2)
    lines = [
        f"# Agent {agent.number}: {agent.name}", "", f"- **ID:** `{agent.id}`", f"- **Stage:** {agent.stage}", f"- **Requires trained ML model:** {'yes' if agent.requires_ml_model else 'no'}", "",
        "## Role", "", agent.description, "", "## Responsibilities", "", *[f"- {r}" for r in agent.responsibilities], "",
        "## Task boundaries", "", *[f"- {b}" for b in spec["boundaries"]], "",
        "## Input requirements", "", "```json", inp, "```", "", "## Output requirements", "",
        "Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).",
        "", "```json", out, "```", "",
        "## Tools", "", *[f"- `{t}`" for t in agent.tools], "", "## Knowledge sources", "", *([f"- `knowledge_bases/{d}`" for d in agent.knowledge_domains] or ["- none"]), "",
        "## Security restrictions", "", *[f"- {s}" for s in COMMON_SECURITY], "",
        "## Example", "", "```json", json.dumps(spec["example"], indent=2), "```", "",
        "## Error handling", "", *[f"- {e}" for e in COMMON_ERRORS], f"- Timeout: {agent.timeout_seconds:g}s; max attempts: {agent.max_attempts}.", "",
        "## Evaluation criteria", "", *[f"- {e}" for e in spec["evaluation"]], "",
    ]
    return "\n".join(lines)


def write_all() -> dict[str, int]:
    root = Path(get_settings().agents_dir)
    n = 0
    for agent in all_agents().values():
        path = root / agent.stage / f"{agent.id}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        (path.parent / ".gitkeep").unlink(missing_ok=True)
        path.write_text(render(agent), encoding="utf-8")
        n += 1
    return {"instruction_files": n}
