"""Explainable candidate–job compatibility.

final = 0.50 * semantic_similarity + 0.30 * skill_coverage + 0.20 * experience_relevance   (all in 0..1)

The score describes how well a profile matches a posting's text and requirements. It is not a probability of
being hired, and it never uses protected characteristics (the inputs are skills, experience and text only).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.ai.embeddings import cosine, model_version

WEIGHTS = {"semantic_similarity": 0.50, "skill_coverage": 0.30, "experience_relevance": 0.20}
DISCLAIMER = "Compatibility describes profile–job fit. It is not the probability of being hired."


@dataclass
class JobRequirements:
    required: list[str]
    preferred: list[str]
    critical: list[str]
    experience_min: float
    experience_max: float | None


def semantic_similarity(resume_vec, job_vec) -> float:
    """Cosine similarity of normalised embeddings, clipped to 0..1 (MiniLM cosine rarely goes negative)."""
    return max(0.0, min(1.0, cosine(resume_vec, job_vec)))


def skill_coverage(candidate: set[str], req: JobRequirements, related: dict[str, list[str]]) -> tuple[float, dict]:
    """Required skills weigh 1.0 (critical 1.5), preferred 0.5. A related skill gives half credit."""
    total = earned = 0.0
    matched, partial, missing = [], [], []
    cand_lower = {c.lower() for c in candidate}
    for skill, weight in [(s, 1.5 if s in req.critical else 1.0) for s in req.required] + [(s, 0.5) for s in req.preferred]:
        total += weight
        if skill.lower() in cand_lower:
            earned += weight
            matched.append(skill)
        else:
            rel = [r for r in related.get(skill, []) if r.lower() in cand_lower]
            if rel:
                earned += weight * 0.5
                partial.append({"skill": skill, "via": rel})
            else:
                missing.append(skill)
    if total == 0:
        return 0.5, {"matched": [], "partial": [], "missing": [], "note": "job lists no structured skills; neutral 0.5 used"}
    return earned / total, {"matched": matched, "partial": partial, "missing": missing}


def experience_relevance(candidate_years: float | None, req: JobRequirements) -> tuple[float, str]:
    if candidate_years is None:
        return 0.5, "candidate experience unknown; neutral 0.5 used"
    lo = req.experience_min or 0
    hi = req.experience_max
    if candidate_years >= lo and (hi is None or candidate_years <= hi + 2):
        return 1.0, f"{candidate_years:.1f} years meets the {lo:g}{'-' + format(hi, 'g') if hi else '+'} year requirement"
    if candidate_years < lo:
        ratio = candidate_years / lo if lo else 1.0
        return round(max(0.0, ratio), 3), f"{candidate_years:.1f} years is below the {lo:g} year minimum"
    return 0.8, f"{candidate_years:.1f} years exceeds the {hi:g} year maximum (may be over-qualified)"


def compute_match(
    resume_vec, job_vec, candidate_skills: set[str], req: JobRequirements, candidate_years: float | None, related: dict[str, list[str]]
) -> dict[str, Any]:
    sem = semantic_similarity(resume_vec, job_vec)
    cov, cov_detail = skill_coverage(candidate_skills, req, related)
    exp, exp_reason = experience_relevance(candidate_years, req)
    final = WEIGHTS["semantic_similarity"] * sem + WEIGHTS["skill_coverage"] * cov + WEIGHTS["experience_relevance"] * exp
    return {
        "semantic_similarity": round(sem, 4),
        "skill_coverage": round(cov, 4),
        "experience_relevance": round(exp, 4),
        "final_score": round(final * 100, 1),
        "explanation": {
            "formula": "50% semantic similarity + 30% skill coverage + 20% experience relevance",
            "components": [
                {"name": "semantic_similarity", "value": round(sem, 4), "weight": 0.5, "contribution": round(50 * sem, 1),
                 "reason": "cosine similarity between resume and job description embeddings"},
                {"name": "skill_coverage", "value": round(cov, 4), "weight": 0.3, "contribution": round(30 * cov, 1),
                 "reason": f"{len(cov_detail.get('matched', []))} matched, {len(cov_detail.get('partial', []))} partial, {len(cov_detail.get('missing', []))} missing"},
                {"name": "experience_relevance", "value": round(exp, 4), "weight": 0.2, "contribution": round(20 * exp, 1), "reason": exp_reason},
            ],
            "skills": cov_detail,
            "embedding_model": model_version(),
            "disclaimer": DISCLAIMER,
        },
    }
