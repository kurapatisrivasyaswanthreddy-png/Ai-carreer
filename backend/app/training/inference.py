"""Loading deployed models from the registry for inference."""

from __future__ import annotations

import hashlib
import logging
import threading
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.training import ModelRegistry

log = logging.getLogger(__name__)
_lock = threading.Lock()
_cache: dict[str, tuple[int, object]] = {}


def clear_cache() -> None:
    with _lock:
        _cache.clear()


def active_model(db: Session, name: str):
    entry = db.scalar(select(ModelRegistry).where(ModelRegistry.model_name == name, ModelRegistry.deployment_status == "active"))
    if entry is None:
        return None, None
    with _lock:
        cached = _cache.get(name)
        if cached and cached[0] == entry.version:
            return entry, cached[1]
    path = Path(get_settings().models_dir).parent / entry.artifact_path
    try:
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != entry.artifact_sha256:
            log.error("checksum mismatch for %s v%s; refusing to load", name, entry.version)
            return entry, None
        import joblib

        model = joblib.load(path)
    except Exception:
        log.exception("could not load model %s", name)
        return entry, None
    with _lock:
        _cache[name] = (entry.version, model)
    return entry, model


def section_classifier(db: Session):
    """Return a callable text -> label using the deployed section classifier, or None if none is deployed."""
    _entry, model = active_model(db, "resume_section_classifier")
    if model is None:
        return None

    def predict(text: str) -> str:
        return str(model.predict([text])[0])

    return predict
