"""Nearest-neighbour search over `Embedding` columns.

Uses pgvector's cosine-distance operator when the column is a `vector`; otherwise loads candidate rows and computes
cosine similarity with NumPy. The backend is detected once per process from the database catalog.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from sqlalchemy import text
from sqlalchemy.orm import Session

_backend: str | None = None


def detect_backend(db: Session) -> str:
    global _backend
    if _backend is None:
        row = db.execute(
            text(
                "SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a "
                "JOIN pg_class c ON c.oid = a.attrelid WHERE c.relname = 'knowledge_chunks' AND a.attname = 'embedding'"
            )
        ).scalar()
        _backend = "pgvector" if row and row.startswith("vector") else "array"
    return _backend


def reset_backend_cache() -> None:
    global _backend
    _backend = None


_ALLOWED_TABLES = {"knowledge_chunks", "jobs", "resume_versions"}


def search(
    db: Session,
    table: str,
    query: list[float],
    *,
    k: int = 5,
    where: str = "TRUE",
    params: dict[str, Any] | None = None,
    columns: str = "id",
) -> list[tuple[Any, float]]:
    """Return [(row, similarity)] ordered by cosine similarity, best first.

    `table`, `where` and `columns` must be trusted SQL fragments written in code (never user input); all values go
    through bound `params`.
    """
    if table not in _ALLOWED_TABLES:
        raise ValueError(f"vector search not allowed on {table}")
    params = dict(params or {})
    params["k"] = k
    if detect_backend(db) == "pgvector":
        params["q"] = "[" + ",".join(f"{v:.7f}" for v in query) + "]"
        sql = (
            f"SELECT {columns}, 1 - (embedding <=> CAST(:q AS vector)) AS similarity FROM {table} "
            f"WHERE embedding IS NOT NULL AND ({where}) ORDER BY embedding <=> CAST(:q AS vector) LIMIT :k"
        )
        return [(row, float(row.similarity)) for row in db.execute(text(sql), params)]

    rows = db.execute(
        text(f"SELECT {columns}, embedding FROM {table} WHERE embedding IS NOT NULL AND ({where})"), params
    ).all()
    if not rows:
        return []
    matrix = np.asarray([r.embedding for r in rows], dtype=np.float32)
    q = np.asarray(query, dtype=np.float32)
    norms = np.linalg.norm(matrix, axis=1) * (np.linalg.norm(q) or 1.0)
    sims = matrix @ q / np.where(norms == 0, 1.0, norms)
    order = np.argsort(-sims)[:k]
    return [(rows[i], float(sims[i])) for i in order]
