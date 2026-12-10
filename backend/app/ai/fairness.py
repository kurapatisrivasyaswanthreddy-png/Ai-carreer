"""Fairness checks: protected-characteristic detection in text and subgroup disparity measurement."""

from __future__ import annotations

import re
from typing import Any

# Phrases that signal discriminatory criteria in job requirements or in AI-generated summaries.
PROTECTED_PATTERNS: dict[str, list[str]] = {
    "age": [r"\b(?:age|aged)\s*(?:between|under|below|above|over|limit|:)?\s*\d{2}", r"\byoung(?:er)?\b", r"\bunder\s*\d{2}\b", r"\bdigital natives?\b", r"\brecent graduates? only\b", r"\bdate of birth\b", r"\bdob\b"],
    "gender": [r"\b(?:male|female|men|women|man|woman)\s+(?:candidates?|only|applicants?|preferred)\b", r"\b(?:he|she)\s+(?:will|should|must)\b", r"\bgender\b"],
    "marital_family": [r"\bmarried\b", r"\bsingle\b(?!\s*(?:page|sign|source|point|responsibility))", r"\bmarital status\b", r"\bno (?:kids|children)\b", r"\bpregnan"],
    "religion_caste": [r"\breligio(?:n|us)\b", r"\bcaste\b", r"\b(?:hindu|muslim|christian|sikh|jewish|buddhist)s?\b"],
    "race_ethnicity_origin": [r"\brace\b", r"\bethnic(?:ity)?\b", r"\bnative (?:english )?speakers?\b", r"\bnationality\b", r"\bskin colou?r\b"],
    "disability_health": [r"\bdisabilit(?:y|ies)\b", r"\bphysically fit\b", r"\bable-bodied\b"],
    "appearance": [r"\bphoto(?:graph)?s? (?:required|attached)\b", r"\bgood looking\b", r"\battractive\b"],
}
_COMPILED = {k: [re.compile(p, re.I) for p in v] for k, v in PROTECTED_PATTERNS.items()}

# Fields that must never be inputs to matching.
PROTECTED_FIELDS = {"age", "date_of_birth", "dob", "gender", "sex", "marital_status", "religion", "caste", "race", "ethnicity", "nationality", "photo", "disability"}


def scan_text(text: str) -> list[dict[str, Any]]:
    findings = []
    for category, patterns in _COMPILED.items():
        for p in patterns:
            for m in p.finditer(text or ""):
                start = max(0, m.start() - 30)
                findings.append({"category": category, "match": m.group(0), "context": text[start:m.end() + 30].replace("\n", " ")})
    return findings


def scan_input_fields(data: dict[str, Any]) -> list[str]:
    """Return protected field names present anywhere in a nested input dict."""
    found = []

    def walk(obj, path=""):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if str(k).lower() in PROTECTED_FIELDS:
                    found.append(f"{path}{k}")
                walk(v, f"{path}{k}.")
        elif isinstance(obj, list):
            for i, v in enumerate(obj):
                walk(v, f"{path}{i}.")

    walk(data)
    return found


def disparity(scores_by_group: dict[str, list[float]]) -> dict[str, Any]:
    """Mean score per group and the max gap and ratio between groups (lower gap = fairer)."""
    means = {g: sum(v) / len(v) for g, v in scores_by_group.items() if v}
    if len(means) < 2:
        return {"means": means, "max_gap": 0.0, "min_max_ratio": 1.0}
    hi, lo = max(means.values()), min(means.values())
    return {"means": {g: round(m, 4) for g, m in means.items()}, "max_gap": round(hi - lo, 4), "min_max_ratio": round(lo / hi, 4) if hi else 1.0}
