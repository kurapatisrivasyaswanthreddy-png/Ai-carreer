"""Interview question generation and rubric-based answer evaluation.

Generation selects questions from the curated bank for the candidate's target skills (technical/coding), general
HR and scenario questions, and creates resume-specific questions from the candidate's own projects/experience.

Evaluation compares the answer with each rubric point using embedding similarity (plus keyword overlap as a second
signal). Scores on five criteria are derived transparently from coverage, length and structure signals.
"""

from __future__ import annotations

import random
import re
from typing import Any

import numpy as np

from app.ai.embeddings import embed, model_version
from app.ai.knowledge import questions

EVALUATOR_VERSION = "rubric-embedding-v1"
_WORD = re.compile(r"[a-z0-9+#]+")
_STOP = set("a an the of to in on for and or is are be with by as at it this that from into when you your we".split())
POINT_THRESHOLD = 0.45  # cosine similarity for a rubric point to count as covered (calibrated in ml/benchmarks)


def generate_questions(skills: list[str], resume: dict[str, Any] | None, count: int = 8, seed: int | None = None) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    bank = questions()
    skill_l = {s.lower() for s in skills}
    tech = [q for q in bank if q[0] and q[0].lower() in skill_l]
    general = [q for q in bank if q[0] is None]
    rng.shuffle(tech)
    rng.shuffle(general)

    out: list[dict[str, Any]] = []
    n_tech = max(1, round(count * 0.5)) if tech else 0
    for s, cat, diff, text, points in tech[:n_tech]:
        out.append({"category": cat, "skill": s, "difficulty": diff, "question": text, "reference_points": points, "source": "question_bank"})

    # Resume-specific questions from the candidate's own content.
    if resume:
        for proj in (resume.get("projects") or [])[:2]:
            title = proj.splitlines()[0][:120]
            out.append({
                "category": "resume", "skill": None, "difficulty": "medium",
                "question": f"Walk me through your project \"{title}\". What was your role, which technical decisions did you make and what was the result?",
                "reference_points": ["problem being solved", "your specific role", "technical decisions and trade-offs", "measurable result", "what you would improve"],
                "source": "resume:projects",
            })
        for exp in (resume.get("experience") or [])[:1]:
            out.append({
                "category": "resume", "skill": None, "difficulty": "medium",
                "question": f"In your role \"{exp['title_line'][:100]}\", what was your most significant contribution?",
                "reference_points": ["specific situation", "actions you took", "skills used", "quantified result"],
                "source": "resume:experience",
            })

    for s, cat, diff, text, points in general:
        if len(out) >= count:
            break
        out.append({"category": cat, "skill": None, "difficulty": diff, "question": text, "reference_points": points, "source": "question_bank"})
    return out[:count]


def _tokens(text: str) -> set[str]:
    return {w for w in _WORD.findall(text.lower()) if w not in _STOP and len(w) > 1}


def evaluate_answer(question: str, reference_points: list[str], answer: str) -> dict[str, Any]:
    answer = answer.strip()
    words = answer.split()
    if len(words) < 3:
        return {
            "technical_accuracy": 0.0, "relevance": 0.0, "clarity": 0.0, "completeness": 0.0, "problem_solving": 0.0, "overall": 0.0,
            "covered_points": [], "missed_points": list(reference_points),
            "suggestions": ["Give a complete answer of at least a few sentences."], "evaluator_version": EVALUATOR_VERSION,
            "embedding_model": model_version(),
        }

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", answer) if len(s.strip().split()) >= 3] or [answer]
    vecs = embed([question, answer, *reference_points, *sentences])
    q_vec, a_vec = vecs[0], vecs[1]
    p_vecs = vecs[2:2 + len(reference_points)]
    s_vecs = vecs[2 + len(reference_points):]

    covered, missed, point_scores = [], [], []
    a_tokens = _tokens(answer)
    for point, pv in zip(reference_points, p_vecs):
        sem = float(np.max(s_vecs @ pv)) if len(s_vecs) else 0.0
        kw = _tokens(point)
        overlap = len(kw & a_tokens) / len(kw) if kw else 0.0
        score = max(sem, overlap)
        point_scores.append(score)
        (covered if sem >= POINT_THRESHOLD or overlap >= 0.6 else missed).append(point)

    coverage = len(covered) / len(reference_points) if reference_points else 0.0
    relevance = max(0.0, min(1.0, (float(a_vec @ q_vec) - 0.1) / 0.6))
    avg_len = len(words) / len(sentences)
    clarity = 1.0 - min(abs(avg_len - 18) / 30, 0.6) - (0.2 if len(words) > 400 else 0.0)
    clarity = max(0.0, min(1.0, clarity))
    length_factor = min(len(words) / 60, 1.0)
    completeness = round(0.8 * coverage + 0.2 * length_factor, 4)
    technical = round(float(np.mean(point_scores)) if point_scores else 0.0, 4)
    reasoning = len(re.findall(r"\b(because|therefore|so that|trade-?off|instead|first|then|finally|for example|e\.g\.|which means|result)\b", answer.lower()))
    problem_solving = round(min(1.0, 0.5 * coverage + 0.1 * reasoning), 4)

    scores = {
        "technical_accuracy": round(technical * 10, 1),
        "relevance": round(relevance * 10, 1),
        "clarity": round(clarity * 10, 1),
        "completeness": round(completeness * 10, 1),
        "problem_solving": round(problem_solving * 10, 1),
    }
    overall = round(0.3 * scores["technical_accuracy"] + 0.2 * scores["relevance"] + 0.15 * scores["clarity"]
                    + 0.2 * scores["completeness"] + 0.15 * scores["problem_solving"], 1)

    suggestions = [f"Cover: {p}." for p in missed[:4]]
    if len(words) < 40:
        suggestions.append("Expand your answer with a concrete example.")
    if reasoning == 0:
        suggestions.append("Explain your reasoning (why, trade-offs, results), not only what you did.")
    if clarity < 0.6:
        suggestions.append("Use shorter, well-structured sentences.")
    return {**scores, "overall": overall, "covered_points": covered, "missed_points": missed, "suggestions": suggestions,
            "evaluator_version": EVALUATOR_VERSION, "embedding_model": model_version()}
