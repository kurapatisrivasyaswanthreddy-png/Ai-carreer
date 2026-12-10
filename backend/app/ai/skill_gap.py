"""Skill gap analysis between a candidate's skills and a target (job or career path)."""

from __future__ import annotations

from typing import Any

from app.ai.knowledge import skill_index, normalize


def analyze_gap(candidate: set[str], required: list[str], preferred: list[str], critical: list[str] | None = None) -> dict[str, Any]:
    idx = skill_index()
    cand = {c.lower() for c in candidate}
    critical = critical or []
    rows = []
    for skill in list(dict.fromkeys(required + preferred)):
        info = idx.get(normalize(skill), {})
        importance = "required" if skill in required else "preferred"
        is_critical = skill in critical
        related = [r for r in info.get("related", []) if r.lower() in cand]
        if skill.lower() in cand:
            status = "matching"
        elif related:
            status = "partial"
        else:
            status = "missing"
        hours = info.get("hours", 20)
        if status == "partial":
            hours = round(hours * 0.5)
        elif status == "matching":
            hours = 0
        priority = (
            "critical" if status != "matching" and is_critical
            else "high" if status == "missing" and importance == "required"
            else "medium" if status != "matching" and importance == "required"
            else "low" if status != "matching"
            else "none"
        )
        rows.append({
            "skill": skill, "category": info.get("category", "other"), "importance": importance, "is_critical": is_critical,
            "status": status, "related_skills_held": related, "estimated_hours": hours, "priority": priority,
        })

    def ratio(items):
        if not items:
            return None
        pts = sum(1 if r["status"] == "matching" else 0.5 if r["status"] == "partial" else 0 for r in items)
        return round(pts / len(items), 4)

    req_rows = [r for r in rows if r["importance"] == "required"]
    pref_rows = [r for r in rows if r["importance"] == "preferred"]
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3, "none": 4}
    gaps = sorted([r for r in rows if r["status"] != "matching"], key=lambda r: (order[r["priority"]], -r["estimated_hours"]))
    return {
        "skills": rows,
        "matching": [r["skill"] for r in rows if r["status"] == "matching"],
        "partial": [r["skill"] for r in rows if r["status"] == "partial"],
        "missing": [r["skill"] for r in rows if r["status"] == "missing"],
        "critical_missing": [r["skill"] for r in rows if r["is_critical"] and r["status"] != "matching"],
        "required_coverage": ratio(req_rows),
        "preferred_coverage": ratio(pref_rows),
        "overall_coverage": ratio(rows),
        "total_learning_hours": sum(r["estimated_hours"] for r in rows),
        "prioritised_gaps": gaps,
    }
