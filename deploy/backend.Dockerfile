# Backend image for Google Cloud Run. Build context = repository root (needs knowledge_bases/ and agents/).
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/app/.hf \
    KNOWLEDGE_DIR=/app/knowledge_bases \
    AGENTS_DIR=/app/agents

WORKDIR /app/backend

COPY backend/requirements.txt .
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch \
 && pip install -r requirements.txt

# Bake the embedding model into the image so instances never download it at runtime.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"

COPY backend/ /app/backend/
COPY knowledge_bases/ /app/knowledge_bases/
COPY agents/ /app/agents/

RUN useradd --create-home --uid 10001 app && chown -R app /app
USER app
ENV HF_HUB_OFFLINE=1

# Cloud Run sets $PORT. Migrations run in the Cloud Run job, not on every instance start.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
