# Development progress

| Phase | Scope | Status |
|---|---|---|
| 1 | Project setup, landing, login/registration | Done |
| 2 | Auth & roles: logout/revocation, logout-all, password change/reset, rate limits, admin-provisioned HR/admin, RBAC | Done, tested |
| 3 | Resume intelligence: PDF/DOCX, sections, contacts, skills, experience, education, score, corrections, versions | Done, tested |
| 4 | Jobs: listings, filters, saved jobs, embeddings, 50/30/20 matching, duplicates, expiry, Remotive import | Done, tested |
| 5 | Skill gaps, career paths, roadmaps, readiness | Done, tested |
| 6 | Interview questions, rubric evaluation, sessions | Done, tested |
| 7 | Agent foundation: envelopes, runtime (timeouts, retries, isolation, idempotency), LangGraph, Celery | Done, tested |
| 8–11 | 10 departmental, 5 validation, 4 specialist agents, Chief orchestrator | Done, tested |
| 12 | Datasets, RAG, training pipeline, model registry, benchmarks, feedback, drift, training dashboard | Done, tested |
| 13–14 | Recruiter/HR modules, offers, PDF, Agent 21, SMTP, responses, notifications | Done, tested (real SMTP in tests) |
| 15 | Dashboards for all roles from live data | Done |
| 16 | Tests: 42 pytest, 88 Vitest, 8 Playwright E2E | Done |
| 17 | Docker, CI, Render, Vercel configs | Written, not deployed or run |

## Known gaps

- pgvector is not installed in the local Windows PostgreSQL; local search uses `real[]` + NumPy cosine. The pgvector
  path (migration conversion + `<=>` queries) is implemented but only exercised where pgvector exists (Docker/CI).
- Redis/Celery not installed locally; tasks run eagerly in-process. The worker path is configured but unrun.
- spaCy is blocked by Application Control; NER is rule-based plus the trained section classifier.
- Training and most benchmark data are synthetic; see docs/training for what the numbers do and do not show.
- No benchmark suites yet for agents 2, 8, 9, 10, 16–19 (they are reported as not production-ready).
- Gmail API integration is not implemented; SMTP (including Gmail SMTP with an app password) is.
- No real ESCO/O*NET dataset import: career paths reference O*NET codes but the taxonomy is project-authored.
- Access tokens live in `localStorage`; moving to httpOnly cookies would reduce XSS exposure.
