"""Private file storage under STORAGE_DIR. Paths are generated server-side; user filenames are never used as paths."""

import hashlib
import uuid
from pathlib import Path

from app.core.config import get_settings


def _root() -> Path:
    root = Path(get_settings().storage_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def save_bytes(category: str, data: bytes, suffix: str) -> tuple[str, str]:
    """Store data, return (relative_path, sha256)."""
    if category not in {"resumes", "offers", "datasets", "models"}:
        raise ValueError("unknown storage category")
    folder = _root() / category
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}{suffix}"
    (folder / name).write_bytes(data)
    return f"{category}/{name}", hashlib.sha256(data).hexdigest()


def resolve(rel_path: str) -> Path:
    root = _root()
    path = (root / rel_path).resolve()
    if root not in path.parents:
        raise ValueError("path escapes storage root")
    return path


def delete(rel_path: str) -> None:
    try:
        resolve(rel_path).unlink(missing_ok=True)
    except ValueError:
        pass
