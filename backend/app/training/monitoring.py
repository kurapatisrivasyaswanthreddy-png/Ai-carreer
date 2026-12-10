"""Performance and drift monitoring for deployed models."""

from __future__ import annotations

import math
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.resume import ResumeVersion
from app.models.training import DatasetVersion, ModelRegistry

PSI_THRESHOLD = 0.25
MIN_SAMPLES = 50


def _psi(expected: dict[str, float], actual: dict[str, float]) -> float:
    total = 0.0
    for k in set(expected) | set(actual):
        e, a = max(expected.get(k, 0), 1e-4), max(actual.get(k, 0), 1e-4)
        total += (a - e) * math.log(a / e)
    return total


def section_drift(db: Session, days: int = 30) -> dict[str, Any]:
    """Population Stability Index between the training label distribution and the distribution of sections found in
    resumes analysed recently. Needs at least MIN_SAMPLES recent sections to report drift."""
    model = db.scalar(select(ModelRegistry).where(ModelRegistry.model_name == "resume_section_classifier", ModelRegistry.deployment_status == "active"))
    if model is None or model.dataset_version_id is None:
        return {"status": "no_active_model", "drift_detected": False}
    dv = db.get(DatasetVersion, model.dataset_version_id)
    train_dist = dv.validation_report.get("label_distribution", {})
    total_train = sum(train_dist.values()) or 1
    expected = {k: v / total_train for k, v in train_dist.items()}
    since = datetime.now(UTC) - timedelta(days=days)
    counts: Counter = Counter()
    for parsed in db.scalars(select(ResumeVersion.parsed).where(ResumeVersion.created_at >= since, ResumeVersion.parsed.is_not(None))):
        for s in parsed.get("sections_found", []):
            if s in expected:
                counts[s] += 1
    n = sum(counts.values())
    if n < MIN_SAMPLES:
        return {"status": "insufficient_data", "samples": n, "required": MIN_SAMPLES, "drift_detected": False}
    actual = {k: v / n for k, v in counts.items()}
    psi = _psi(expected, actual)
    return {"status": "ok", "samples": n, "psi": round(psi, 4), "threshold": PSI_THRESHOLD, "drift_detected": psi > PSI_THRESHOLD,
            "expected": {k: round(v, 3) for k, v in expected.items()}, "actual": {k: round(v, 3) for k, v in actual.items()}}
