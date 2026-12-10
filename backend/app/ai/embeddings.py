"""Text embeddings.

Primary backend: sentence-transformers/all-MiniLM-L6-v2 (384-d, runs locally on CPU).
Fallback backend: a deterministic feature-hashing embedding (bag of word uni/bi-grams). It has no semantic
knowledge and exists only so the platform keeps working when the model cannot be loaded. Every caller records
`model_version()`, so outputs always say which backend produced them.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
from functools import lru_cache

import numpy as np

from app.core.config import get_settings
from app.database.types import EMBEDDING_DIM

log = logging.getLogger(__name__)
_lock = threading.Lock()
_model = None
_backend: str | None = None
_TOKEN = re.compile(r"[a-z0-9+#.]+")


def _load() -> None:
    global _model, _backend
    if _backend is not None:
        return
    with _lock:
        if _backend is not None:
            return
        settings = get_settings()
        if settings.embedding_backend == "hashing":
            _backend = "hashing"
            return
        try:
            from sentence_transformers import SentenceTransformer

            _model = SentenceTransformer(settings.embedding_model, device="cpu")
            _backend = "sentence-transformers"
        except Exception as exc:  # pragma: no cover - depends on environment
            if settings.embedding_backend == "sentence-transformers":
                raise
            log.warning("Falling back to hashing embeddings: %s", exc)
            _backend = "hashing"


def model_version() -> str:
    _load()
    if _backend == "sentence-transformers":
        return get_settings().embedding_model
    return "hashing-v1"


def _hash_embed(text: str) -> np.ndarray:
    vec = np.zeros(EMBEDDING_DIM, dtype=np.float32)
    tokens = _TOKEN.findall(text.lower())
    grams = tokens + [f"{a} {b}" for a, b in zip(tokens, tokens[1:])]
    for g in grams:
        h = int.from_bytes(hashlib.blake2b(g.encode(), digest_size=8).digest(), "little")
        vec[h % EMBEDDING_DIM] += 1.0 if (h >> 63) & 1 else -1.0
    norm = np.linalg.norm(vec)
    return vec / norm if norm else vec


def embed(texts: list[str]) -> np.ndarray:
    """Return an (n, 384) float32 array of L2-normalised embeddings."""
    _load()
    if not texts:
        return np.zeros((0, EMBEDDING_DIM), dtype=np.float32)
    if _backend == "sentence-transformers":
        return np.asarray(
            _model.encode(texts, normalize_embeddings=True, batch_size=32, show_progress_bar=False), dtype=np.float32
        )
    return np.stack([_hash_embed(t) for t in texts])


@lru_cache(maxsize=4096)
def _embed_cached(text: str) -> tuple[float, ...]:
    return tuple(float(x) for x in embed([text])[0])


def embed_one(text: str) -> list[float]:
    return list(_embed_cached(text[:8000]))


def cosine(a, b) -> float:
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if not na or not nb:
        return 0.0
    return float(np.dot(a, b) / (na * nb))
