"""Load structured knowledge files from knowledge_bases/ (taxonomy, careers, question bank, resources, certs)."""

import runpy
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.config import get_settings


def _load(rel: str, name: str) -> Any:
    path = Path(get_settings().knowledge_dir) / rel
    return runpy.run_path(str(path))[name]


@lru_cache
def skills() -> list[tuple]:
    return _load("skills/taxonomy.py", "SKILLS")


@lru_cache
def career_paths() -> list[dict]:
    return _load("careers/career_paths.py", "CAREER_PATHS")


@lru_cache
def questions() -> list[tuple]:
    return _load("interviews/question_bank.py", "QUESTIONS")


@lru_cache
def resources() -> list[tuple]:
    return _load("learning/resources.py", "RESOURCES")


@lru_cache
def certifications() -> list[tuple]:
    return _load("certifications/certifications.py", "CERTIFICATIONS")


@lru_cache
def skill_index() -> dict[str, dict]:
    """normalized name -> {name, category, hours, aliases, related}."""
    out = {}
    for name, category, hours, aliases, related in skills():
        out[normalize(name)] = {"name": name, "category": category, "hours": hours, "aliases": aliases, "related": related}
    return out


def normalize(name: str) -> str:
    return " ".join(name.lower().split())


def canonical(name: str) -> str | None:
    """Map a skill name or alias to its canonical taxonomy name."""
    key = normalize(name)
    idx = skill_index()
    if key in idx:
        return idx[key]["name"]
    for entry in idx.values():
        if key in (normalize(a) for a in entry["aliases"]):
            return entry["name"]
    return None
