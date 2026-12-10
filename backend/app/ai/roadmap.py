"""Personalised weekly learning roadmap from prioritised skill gaps.

Gaps are ordered by priority and prerequisites (a skill's related skills that are also gaps come first), then
packed into weeks using the candidate's weekly study hours. Each module gets objectives, a project and tasks
linked to curated resources.
"""

from __future__ import annotations

import math
from typing import Any

from app.ai.knowledge import resources, skill_index, normalize

PROJECT_TEMPLATES = {
    "language": "Build a command-line tool in {skill} that reads a CSV file and prints summary statistics.",
    "frontend": "Build a responsive single-page app with {skill} that fetches data from a public API and handles loading and error states.",
    "backend": "Build a REST API with {skill} with CRUD endpoints, validation, authentication and tests.",
    "data": "Analyse a public dataset with {skill} and publish a short report with three charts and your conclusions.",
    "ml": "Train and evaluate a model using {skill} on a public dataset; report a baseline, your model and the metrics.",
    "cloud": "Deploy a small web app on {skill} using infrastructure you can tear down, and document the architecture.",
    "devops": "Containerise or automate an existing project using {skill} and document how to run it.",
    "security": "Run a {skill} exercise on an intentionally vulnerable lab (e.g. OWASP Juice Shop) and write up findings.",
    "mobile": "Build a two-screen {skill} app with local storage and one network call.",
    "cs": "Solve ten {skill} practice problems and explain the complexity of each solution.",
}
DEFAULT_PROJECT = "Apply {skill} in a small project and write a README describing what you built and learned."


def _resources_for(skill: str) -> list[dict[str, str]]:
    return [
        {"title": t, "url": u, "provider": p, "type": ty, "level": lv}
        for s, t, u, p, ty, lv in resources()
        if s.lower() == skill.lower()
    ]


def build_roadmap(gaps: list[dict[str, Any]], weekly_hours: int, target_role: str) -> dict[str, Any]:
    idx = skill_index()
    weekly_hours = max(2, min(weekly_hours, 60))
    gap_names = {g["skill"] for g in gaps}

    # Prerequisite ordering: a gap whose related skills are also gaps is scheduled after them.
    def prereqs(skill: str) -> list[str]:
        return [r for r in idx.get(normalize(skill), {}).get("related", []) if r in gap_names and r != skill]

    ordered, seen = [], set()

    def visit(g, depth=0):
        if g["skill"] in seen or depth > 5:
            return
        for p in prereqs(g["skill"]):
            pg = next((x for x in gaps if x["skill"] == p), None)
            if pg and idx.get(normalize(p), {}).get("hours", 99) <= idx.get(normalize(g["skill"]), {}).get("hours", 99):
                visit(pg, depth + 1)
        seen.add(g["skill"])
        ordered.append(g)

    for g in gaps:
        visit(g)

    modules, week = [], 1
    for g in ordered:
        hours = max(g.get("estimated_hours") or 10, 4)
        weeks = max(1, math.ceil(hours / weekly_hours))
        category = g.get("category", "other")
        res = _resources_for(g["skill"])
        study, practice, project = round(hours * 0.4, 1), round(hours * 0.3, 1), round(hours * 0.3, 1)
        modules.append({
            "week": week,
            "weeks": weeks,
            "title": f"{g['skill']} ({'build on what you know' if g['status'] == 'partial' else 'fundamentals'})",
            "skill": g["skill"],
            "objectives": [
                f"Explain the core concepts of {g['skill']} and when to use it.",
                f"Complete hands-on exercises using {g['skill']}.",
                f"Ship a small project that demonstrates {g['skill']}.",
            ],
            "prerequisites": prereqs(g["skill"]),
            "project": PROJECT_TEMPLATES.get(category, DEFAULT_PROJECT).format(skill=g["skill"]),
            "study_hours": hours,
            "priority": g.get("priority"),
            "tasks": [
                {"title": f"Study: {res[0]['title']}" if res else f"Study the official {g['skill']} documentation", "task_type": "study",
                 "estimated_hours": study, "resource_url": res[0]["url"] if res else None},
                {"title": f"Practice: complete exercises with {g['skill']}", "task_type": "practice", "estimated_hours": practice, "resource_url": res[1]["url"] if len(res) > 1 else None},
                {"title": "Project: " + PROJECT_TEMPLATES.get(category, DEFAULT_PROJECT).format(skill=g["skill"]), "task_type": "project", "estimated_hours": project, "resource_url": None},
                {"title": f"Review: write notes and add {g['skill']} evidence to your resume", "task_type": "review", "estimated_hours": 1, "resource_url": None},
            ],
        })
        week += weeks
    return {
        "target_role": target_role,
        "weekly_hours": weekly_hours,
        "total_weeks": max(week - 1, 0),
        "total_hours": round(sum(m["study_hours"] for m in modules), 1),
        "modules": modules,
        "rationale": {
            "ordering": "priority (critical → high → medium → low), prerequisites first",
            "hours_source": "taxonomy learning-hour estimates, halved for partially held skills",
        },
    }
