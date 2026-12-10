"""Career path recommendation.

fit = 0.6 * core-skill coverage + 0.25 * supporting-skill coverage + 0.15 * semantic similarity between the
candidate profile text and the career summary. Reasons list the concrete skills behind each recommendation.
"""

from __future__ import annotations

from typing import Any

from app.ai.embeddings import cosine, embed_one, model_version
from app.ai.knowledge import career_paths, skill_index, normalize

MODEL_VERSION = "career-rules-v1"


def _coverage(cand: set[str], skills: list[str]) -> tuple[float, list[str], list[str]]:
    idx = skill_index()
    have, partial_credit, missing = [], 0.0, []
    for s in skills:
        if s.lower() in cand:
            have.append(s)
        elif any(r.lower() in cand for r in idx.get(normalize(s), {}).get("related", [])):
            partial_credit += 0.5
            missing.append(s)
        else:
            missing.append(s)
    return ((len(have) + partial_credit) / len(skills) if skills else 0.0), have, missing


def recommend_careers(candidate_skills: set[str], profile_text: str, top_k: int = 5, targets: list[str] | None = None) -> list[dict[str, Any]]:
    cand = {s.lower() for s in candidate_skills}
    profile_vec = embed_one(profile_text) if profile_text.strip() else None
    results = []
    for path in career_paths():
        core_cov, core_have, core_missing = _coverage(cand, path["core"])
        sup_cov, sup_have, sup_missing = _coverage(cand, path["supporting"])
        sem = max(0.0, cosine(profile_vec, embed_one(f"{path['name']}. {path['summary']} Skills: {', '.join(path['core'] + path['supporting'])}"))) if profile_vec is not None else 0.0
        fit = 0.6 * core_cov + 0.25 * sup_cov + 0.15 * sem
        reasons = []
        if core_have:
            reasons.append(f"You have {len(core_have)} of {len(path['core'])} core skills: {', '.join(core_have)}.")
        if sup_have:
            reasons.append(f"Supporting skills you hold: {', '.join(sup_have[:6])}.")
        if core_missing:
            reasons.append(f"Core skills to build: {', '.join(core_missing)}.")
        if targets and any(path["name"].lower() in t.lower() or t.lower() in path["name"].lower() for t in targets):
            reasons.append("Matches a target role in your profile.")
        results.append({
            "career_path": path["name"],
            "fit_score": round(fit * 100, 1),
            "summary": path["summary"],
            "reasons": reasons,
            "matched_skills": core_have + sup_have,
            "missing_skills": core_missing + sup_missing[:5],
            "progression": path["progression"],
            "details": {
                "core_coverage": round(core_cov, 3), "supporting_coverage": round(sup_cov, 3), "semantic_similarity": round(sem, 3),
                "formula": "60% core coverage + 25% supporting coverage + 15% profile similarity",
                "onet_reference": f"https://www.onetonline.org/link/summary/{path['onet']}",
                "embedding_model": model_version(),
            },
        })
    results.sort(key=lambda r: -r["fit_score"])
    return results[:top_k]
