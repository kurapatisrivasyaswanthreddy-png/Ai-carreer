"""Explainable resume quality score (internal guidance metric, 0–100).

This is NOT an official score from any commercial applicant tracking system. Each component is a rule with a
stated weight so the candidate can see exactly why points were awarded or missed.
"""

from __future__ import annotations

from typing import Any

from app.ai.resume_parser import REQUIRED_SECTIONS

DISCLAIMER = (
    "This is the platform's internal, explainable resume score. It is not an official score from any commercial "
    "applicant tracking system."
)

WEIGHTS = {
    "contact": 10,
    "sections": 25,
    "skills": 20,
    "experience_quality": 20,
    "education": 10,
    "length": 10,
    "links": 5,
}


def score_resume(parsed: dict[str, Any]) -> dict[str, Any]:
    comps: list[dict[str, Any]] = []
    tips: list[str] = []

    def add(key: str, earned: float, reason: str):
        comps.append({"component": key, "weight": WEIGHTS[key], "earned": round(earned, 1), "reason": reason})

    # Contact
    contact_pts = (5 if parsed.get("email") else 0) + (5 if parsed.get("phone") else 0)
    add("contact", contact_pts, f"email {'found' if parsed.get('email') else 'missing'}, phone {'found' if parsed.get('phone') else 'missing'}")
    if not parsed.get("email"):
        tips.append("Add a professional email address.")
    if not parsed.get("phone"):
        tips.append("Add a phone number.")

    # Sections
    found = set(parsed.get("sections_found", []))
    if parsed.get("email") or parsed.get("phone"):
        found.add("contact")
    missing = [s for s in REQUIRED_SECTIONS if s not in found]
    add("sections", WEIGHTS["sections"] * (len(REQUIRED_SECTIONS) - len(missing)) / len(REQUIRED_SECTIONS),
        f"{len(REQUIRED_SECTIONS) - len(missing)} of {len(REQUIRED_SECTIONS)} key sections present" + (f"; missing: {', '.join(missing)}" if missing else ""))
    for s in missing:
        tips.append(f"Add a clearly headed '{s.capitalize()}' section.")

    # Skills
    n_skills = len(parsed.get("skills", []))
    add("skills", min(n_skills, 12) / 12 * WEIGHTS["skills"], f"{n_skills} recognised skills (full credit at 12)")
    if n_skills < 6:
        tips.append("List more of your relevant technical skills, using standard names (e.g. 'PostgreSQL', 'React').")

    # Experience quality: quantified and action-verb bullets
    stats = parsed.get("stats", {})
    bullets = stats.get("bullet_count", 0)
    if bullets:
        q_ratio = stats.get("quantified_bullets", 0) / bullets
        a_ratio = stats.get("action_verb_bullets", 0) / bullets
        earned = WEIGHTS["experience_quality"] * (0.5 * min(q_ratio / 0.4, 1) + 0.5 * min(a_ratio / 0.6, 1))
        add("experience_quality", earned, f"{stats.get('quantified_bullets', 0)}/{bullets} bullets quantified, {stats.get('action_verb_bullets', 0)}/{bullets} start with an action verb")
        if q_ratio < 0.4:
            tips.append("Quantify more achievements (%, users, time saved, revenue).")
        if a_ratio < 0.6:
            tips.append("Start bullet points with action verbs such as 'Built', 'Reduced', 'Led'.")
    else:
        add("experience_quality", 0, "no experience or project bullet points found")
        tips.append("Describe your experience and projects as bullet points with results.")

    # Education
    add("education", WEIGHTS["education"] if parsed.get("education") else 0,
        "education entry with a recognised degree found" if parsed.get("education") else "no recognised degree found")

    # Length
    words = stats.get("word_count", 0)
    if 300 <= words <= 1000:
        add("length", WEIGHTS["length"], f"{words} words (ideal range 300–1000)")
    elif 150 <= words < 300 or 1000 < words <= 1400:
        add("length", WEIGHTS["length"] / 2, f"{words} words (outside ideal 300–1000)")
        tips.append("Aim for roughly 300–1000 words." if words < 300 else "Shorten the resume; aim for at most two pages.")
    else:
        add("length", 0, f"{words} words (far outside ideal 300–1000)")
        tips.append("Resume length is far from typical; aim for 300–1000 words.")

    # Links
    add("links", WEIGHTS["links"] if parsed.get("links") else 0, "LinkedIn/GitHub link found" if parsed.get("links") else "no LinkedIn or GitHub link")

    total = round(sum(c["earned"] for c in comps), 1)
    completeness = round(100 * (len(REQUIRED_SECTIONS) - len(missing)) / len(REQUIRED_SECTIONS), 1)
    return {
        "score": total,
        "max_score": 100,
        "components": comps,
        "completeness": completeness,
        "missing_sections": missing,
        "recommendations": tips,
        "disclaimer": DISCLAIMER,
    }
