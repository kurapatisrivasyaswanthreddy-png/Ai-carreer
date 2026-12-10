# Deployment

Status: configuration written, **not deployed or verified** on any host.

- **Docker Compose** (`docker-compose.yml`): pgvector PostgreSQL 17, Redis, API, Celery worker, Vite dev frontend.
  With pgvector installed the migration converts embedding columns to `vector(384)` with HNSW indexes. Not run on
  this machine (no Docker installed).
- **CI** (`.github/workflows/ci.yml`): backend pytest against a pgvector service; frontend lint, type-check, Vitest,
  build. Not yet run on GitHub.
- **Backend hosting** (`render.yaml`): API + worker from `backend/Dockerfile`, managed PostgreSQL and Redis. Set
  `CORS_ORIGINS`, `FRONTEND_URL` and SMTP variables. After the first deploy run
  `python -m app.cli bootstrap` and `create-user --role admin` in a Render shell. The Docker image needs
  `knowledge_bases/`, `agents/` and `models/` from the repo root: either build from the repo root or copy them in.
- **Frontend hosting** (`frontend/vercel.json`): SPA rewrites; set `VITE_API_BASE_URL` to the API URL.
- **Production checklist:** strong `JWT_SECRET_KEY`, `ENVIRONMENT=production`, HTTPS only, `EMAIL_BACKEND=smtp`,
  `REDIS_URL` set (shared rate limits, background tasks), database backups before migrations.
