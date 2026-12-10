"""Test fixtures. Tests run against a real PostgreSQL database named by TEST_DATABASE_URL.

The schema is rebuilt with Alembic migrations at session start (so migrations are exercised), reference data
(skills, agents, knowledge index) is seeded once, and all other tables are truncated after every test.
"""

import os
import tempfile
from pathlib import Path

import pytest
from dotenv import dotenv_values

_ROOT = Path(__file__).resolve().parents[2]
_file_env = dotenv_values(_ROOT / ".env")
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL") or _file_env.get("TEST_DATABASE_URL")
if not TEST_DATABASE_URL:
    raise RuntimeError("TEST_DATABASE_URL is not set (see .env.example)")
if TEST_DATABASE_URL == (os.environ.get("DATABASE_URL") or _file_env.get("DATABASE_URL")):
    raise RuntimeError("TEST_DATABASE_URL must differ from DATABASE_URL; tests truncate every table")

_TMP = Path(tempfile.mkdtemp(prefix="aicip-test-"))
# Must happen before the app (and its settings/engine) is imported.
os.environ.update({
    "DATABASE_URL": TEST_DATABASE_URL,
    "ENVIRONMENT": "test",
    "RATE_LIMIT_ENABLED": "false",
    "EMAIL_BACKEND": "log",
    "STORAGE_DIR": str(_TMP / "storage"),
    "MODELS_DIR": str(_TMP / "models"),
    "DATASETS_DIR": str(_TMP / "datasets"),
    "REDIS_URL": "",
    "HF_HUB_OFFLINE": os.environ.get("HF_HUB_OFFLINE", "1"),
})
os.environ.pop("REDIS_URL")
os.environ.setdefault("HF_HOME", str(_ROOT / ".dev" / "hf"))

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.core import rate_limit  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402

REFERENCE_TABLES = {"skills", "learning_resources", "agents", "knowledge_documents", "knowledge_chunks", "alembic_version"}


@pytest.fixture(scope="session", autouse=True)
def _migrated_schema():
    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    cfg.set_main_option("script_location", str(Path(__file__).resolve().parents[1] / "migrations"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    from app.agents.instructions import write_all
    from app.ai.rag import ingest_all
    from app.ai.vector_store import reset_backend_cache
    from app.cli import seed

    reset_backend_cache()
    write_all()
    db = SessionLocal()
    seed(db)
    ingest_all(db)
    db.close()
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def _clean_tables():
    rate_limit.reset()
    yield
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables if t.name not in REFERENCE_TABLES)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
