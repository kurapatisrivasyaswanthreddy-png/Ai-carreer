# Agents

Code: `backend/app/agents/` (departmental, validation, specialist, communication) and
`backend/app/orchestration/chief.py` (Agent 20). Instruction files (Level-1 training) are generated from the
agent classes plus authored boundaries/examples/evaluation criteria: `agents/<stage>/<agent_id>.md`
(`python -m app.cli write-instructions`).

| # | Agent | Stage | Main implementation | Benchmark suite |
|---|---|---|---|---|
| 1 | Resume Intelligence | departmental | parser, skill matcher, trained section classifier, explainable score | skill extraction P/R/F1, section detection |
| 2 | Job Discovery | departmental | filtered search + resume-embedding ranking, duplicates, expiry, Remotive import | none yet |
| 3 | Semantic Job Matching | departmental | MiniLM cosine + skill coverage + experience (50/30/20) | Precision@5, Recall@5, NDCG@5 |
| 4 | Skill Gap Intelligence | departmental | matching/partial/missing with priorities and hours | macro F1 |
| 5 | Career Path Recommendation | departmental | core/supporting coverage + profile similarity | top-1/top-3 accuracy |
| 6 | Learning Roadmap | departmental | prerequisite-ordered weekly plan, curated official resources | constraint checks |
| 7 | Interview Intelligence | departmental | question bank + resume questions; rubric/embedding evaluation | rubric agreement, consistency |
| 8 | Application Tracking | departmental | pipeline, reminders, inactivity | none yet |
| 9 | Recruiter & HR Intelligence | departmental | evidence-quoted applicant summaries; never rejects | none yet |
| 10 | Career Analytics | departmental | readiness and trends from stored records | none yet |
| 11 | Evidence Verification | validation | cited records exist; skills found in resume text | claim verification accuracy |
| 12 | Consistency & Cross-Validation | validation | recomputes scores, cross-agent contradictions | calculation & contradiction detection |
| 13 | Bias & Fairness | validation | protected-term scanner, protected input fields, escalation | detection P/R, name/pronoun swap gap |
| 14 | Privacy & Security | validation | pre-authorisation (role, company, consent), PII redaction | authorization & isolation pass rate |
| 15 | Quality Assurance | validation | envelope + output schema, required fields, confidence | schema/completeness detection |
| 16 | Career Market Intelligence | specialist | skill demand and emerging skills from listings | none yet |
| 17 | Salary Intelligence | specialist | median/quartiles of published ranges, n ≥ 3 | none yet |
| 18 | Certification Intelligence | specialist | official provider pages only | none yet |
| 19 | Career Mentor | specialist | RAG with citations; optional LLM phrasing | none yet |
| 20 | Chief Orchestrator | chief | LangGraph: authorize → route → execute → validate → correct/reject/human review → compose | routing, completion, traceability |
| 21 | Recruitment Communication | communication | offer drafting, PDF, SMTP send, tracking; HR events only | authorized completion, duplicate prevention, tracking |

## Routing (only these agents run per request)

See `ROUTES` in `chief.py`. Example `full_career_report`: stage 1 {3, 5, 8} in parallel → stage 2 {4 (targets the top
match), 18} → stage 3 {10, 19}; then validators 11, 12, 13, 15 in parallel and 14 (post) on all outputs.
Agent 21 appears in no route.

## Status rules

Computed in `backend/app/training/status.py` from records only: instruction file → knowledge indexed for every
declared domain → (Agent 1) training job, registered model, passed held-out evaluation, active model →
latest benchmark passed → platform security suite passed ⇒ `deployed`. Agents without a benchmark suite stay at
`knowledge_indexed`/`configured` with the reason "no benchmark suite defined yet".
