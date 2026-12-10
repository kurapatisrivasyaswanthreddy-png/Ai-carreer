# AI Career Intelligence Platform

Understand Your Skills. Discover Your Opportunities. Build Your Career.

A multi-agent career intelligence and recruitment platform for candidates, recruiters, HR and administrators:
resume analysis, semantic job matching, skill gaps, career paths, learning roadmaps, mock interviews, application
tracking, recruiter decision support and an HR-gated offer workflow with real email delivery. 21 agents are
coordinated by a LangGraph orchestrator, validated by five validation agents, and trained/evaluated with recorded
evidence.

| Doc | Contents |
|---|---|
| [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) | System design, agent communication, training, recruitment lifecycle |
| [docs/agents/README.md](docs/agents/README.md) | The 21 agents, routing table, instruction files |
| [docs/training/README.md](docs/training/README.md) | Datasets, training pipeline, benchmarks, honest limits of the results |
| [docs/security/README.md](docs/security/README.md) | Security and privacy controls |
| [docs/deployment/README.md](docs/deployment/README.md) | Docker, CI, Render/Vercel |
| [docs/api/openapi.json](docs/api/openapi.json) | Generated OpenAPI spec (108 paths) |
| [docs/PROGRESS.md](docs/PROGRESS.md) | Phase status and known gaps |

## Stack

React 19 + TypeScript + Vite + Tailwind 4 + React Router + Recharts · FastAPI + SQLAlchemy 2 + Alembic ·
PostgreSQL 17 (pgvector when available) · sentence-transformers/all-MiniLM-L6-v2 (local CPU) · scikit-learn ·
LangGraph · Celery + Redis (optional locally) · fpdf2 offer PDFs · SMTP (Gmail app password works) · Pytest,
Vitest + Testing Library, Playwright.

No paid APIs are required. An OpenAI-compatible LLM endpoint (e.g. local Ollama) is optional and only phrases
mentor answers from cited context.

## Run locally on Windows (no Docker, no admin rights)

Prerequisites: Python 3.12+, Node.js 20+. PowerShell script execution is disabled on this machine, so commands call
`powershell -ExecutionPolicy Bypass -File` and `npm.cmd` explicitly.

```powershell
# 1. Database: portable PostgreSQL 17 in .dev/, role + databases, .env with generated secrets
powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1 init

# 2. Backend
powershell -ExecutionPolicy Bypass -File scripts/dev-backend.ps1 setup
powershell -ExecutionPolicy Bypass -File scripts/dev-backend.ps1 migrate
cd backend
..\backend\.venv\Scripts\python.exe -m app.cli bootstrap      # skills, agent instructions, RAG index, train + evaluate model, benchmarks
..\backend\.venv\Scripts\python.exe -m app.cli create-user --email admin@example.com --name "Admin" --role admin
..\backend\.venv\Scripts\python.exe -m app.cli create-user --email hr@acme.example --name "HR User" --role hr --company "Acme"
cd ..
powershell -ExecutionPolicy Bypass -File scripts/dev-backend.ps1 serve     # http://localhost:8000 (docs: /docs)

# 3. Frontend (second terminal): http://localhost:5173
cd frontend; npm.cmd install; npm.cmd run dev
```

`create-user` prompts for the password when `--password` is omitted. HR and admin accounts cannot self-register.
After a reboot, start everything (database, API, frontend) and open the site with`r
`powershell -ExecutionPolicy Bypass -File scripts/start-all.ps1`; stop with `scripts/stop-all.ps1`. The first embedding call downloads the MiniLM model (~90 MB) into
`.dev/hf`. Optional: `python -m app.cli import-jobs --search python` imports real listings from Remotive's public API
(each links back to its source).

## Run with Docker

```bash
cp .env.example .env            # set POSTGRES_PASSWORD, JWT_SECRET_KEY
docker compose up --build
docker compose exec backend python -m app.cli bootstrap
```

## Tests

```powershell
powershell -ExecutionPolicy Bypass -File scripts/dev-backend.ps1 test      # 42 pytest tests on real PostgreSQL + real SMTP server
cd frontend
npm.cmd test; npm.cmd run lint; npx.cmd tsc -b; npm.cmd run build           # 88 Vitest tests
# End-to-end (both servers running; uses installed Microsoft Edge):
$env:E2E_HR_EMAIL='...'; $env:E2E_HR_PASSWORD='...'; $env:E2E_RECRUITER_EMAIL='...'; $env:E2E_RECRUITER_PASSWORD='...'
npm.cmd run test:e2e                                                        # 8 Playwright tests: job post → hire
```

## Email

`EMAIL_BACKEND=log` (default) stores messages in `backend/storage/outbox` and marks them `logged`; the UI states
they were not delivered. For real delivery set `EMAIL_BACKEND=smtp` and `SMTP_HOST/PORT/USERNAME/PASSWORD`
(Gmail: `smtp.gmail.com`, port 587, an app password).

## Windows Application Control note

On this machine Smart App Control blocks some unsigned compiled Python extensions. Workarounds in place: SQLAlchemy's
pure-Python build, psycopg's pure-Python driver with `libpq.dll` from the portable PostgreSQL, scikit-learn 1.6.1
(newer wheels were blocked). spaCy is blocked entirely, so NER uses the project's rule-based extractors and a trained
scikit-learn section classifier instead. Docker or WSL avoids all of this.
