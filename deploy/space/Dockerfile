# Single-container image for Hugging Face Spaces (Docker SDK): React build + FastAPI on port 7860.
# The database is external (Neon PostgreSQL, set DATABASE_URL as a Space secret).
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE_URL=/api
RUN npx vite build

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.hf KNOWLEDGE_DIR=/app/knowledge_bases AGENTS_DIR=/app/agents \
    STORAGE_DIR=/tmp/aicip/storage MODELS_DIR=/tmp/aicip/models DATASETS_DIR=/tmp/aicip/datasets \
    STATIC_DIR=/app/web ENVIRONMENT=production EMAIL_BACKEND=log RATE_LIMIT_AUTH_PER_MINUTE=20
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch && pip install -r requirements.txt
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"
COPY backend/ /app/backend/
COPY knowledge_bases/ /app/knowledge_bases/
COPY agents/ /app/agents/
COPY --from=web /web/dist /app/web
RUN useradd -m -u 1000 user && chown -R user /app
USER user
ENV HF_HUB_OFFLINE=1
EXPOSE 7860
CMD ["sh", "-c", "alembic upgrade head && python -m app.cli prod-start && exec uvicorn app.main:app --host 0.0.0.0 --port 7860 --proxy-headers --forwarded-allow-ips='*'"]
