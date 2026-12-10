"""Synthetic, privacy-safe training data for the resume section classifier.

No real person's data is used. Blocks are generated from templates with randomised slots, seeded for
reproducibility. Every record carries a `group` (synthetic resume id) so splits can be grouped to prevent leakage.
"""

from __future__ import annotations

import random

from app.ai import knowledge as kb

NAMES = ["Alex", "Priya", "Chen", "Maria", "Omar", "Sara", "Kenji", "Lena", "Ravi", "Fatima", "Diego", "Anna"]
COMPANIES = ["Northwind Labs", "Acme Analytics", "Bluepeak Systems", "Orbit Software", "Greenfield Retail", "Helix Health", "Nimbus Cloud", "Quantix"]
SCHOOLS = ["State University", "Institute of Technology", "City College", "National University", "Polytechnic Institute"]
DEGREES = ["B.Tech in Computer Science", "B.Sc in Information Technology", "M.Sc in Data Science", "Bachelor of Engineering", "MBA", "M.Tech in Software Engineering", "Diploma in Computer Applications"]
ROLES = ["Software Engineer", "Data Analyst", "Backend Developer", "Frontend Developer", "DevOps Engineer", "ML Engineer", "QA Engineer", "Intern"]
VERBS = ["Built", "Developed", "Designed", "Led", "Automated", "Reduced", "Improved", "Migrated", "Implemented", "Optimised"]
OBJECTS = ["a reporting dashboard", "REST APIs for orders", "the CI pipeline", "a recommendation service", "data ingestion jobs", "the login flow", "test automation", "a monitoring stack"]
RESULTS = ["cutting load time by {n}%", "serving {k} users", "saving {h} hours per week", "reducing errors by {n}%", "improving accuracy to {n}%"]
CERTS = [c[0] for c in []]
AWARDS = ["Winner, {c} Hackathon {y}", "Employee of the Quarter, {co}", "Dean's List {y}", "Top {n}% in national coding contest", "Best Paper Award at {c} Conference"]
SUMMARIES = [
    "{role} with {y} years of experience building {thing}. Skilled in {s1} and {s2}.",
    "Motivated {role} focused on {thing}, with strong {s1} and {s2} skills.",
    "Results-driven professional with {y}+ years in {thing}; experienced with {s1}, {s2} and {s3}.",
    "Recent graduate seeking a {role} role. Passionate about {thing} using {s1}.",
]
THINGS = ["scalable web services", "data pipelines", "analytics dashboards", "cloud infrastructure", "machine learning models", "mobile apps"]
PROJECT_T = ["{title}: {verb} {obj} using {s1} and {s2}. {result}.", "{title} - Personal project. Implemented {obj} with {s1}; deployed on {s2}.",
             "{title}\nTech: {s1}, {s2}, {s3}\n{verb} {obj}, {result}."]
PROJECT_TITLES = ["Expense Tracker", "Movie Recommender", "Chat Application", "Inventory System", "Weather Dashboard", "Resume Parser", "Portfolio Website", "Fraud Detector"]


def _skills(rng: random.Random, n: int) -> list[str]:
    return rng.sample([s[0] for s in kb.skills()], n)


def _result(rng):
    return rng.choice(RESULTS).format(n=rng.randint(10, 60), k=f"{rng.randint(1, 50)},000", h=rng.randint(2, 20))


def block(label: str, rng: random.Random) -> str:
    s = _skills(rng, 4)
    y = rng.randint(1, 12)
    if label == "summary":
        return rng.choice(SUMMARIES).format(role=rng.choice(ROLES), y=y, thing=rng.choice(THINGS), s1=s[0], s2=s[1], s3=s[2])
    if label == "experience":
        start = rng.randint(2012, 2022)
        lines = [f"{rng.choice(ROLES)} | {rng.choice(COMPANIES)} | {rng.choice(['Jan', 'Mar', 'Jun', 'Sep'])} {start} - {rng.choice(['Present', str(start + rng.randint(1, 3))])}"]
        for _ in range(rng.randint(1, 3)):
            lines.append(f"- {rng.choice(VERBS)} {rng.choice(OBJECTS)} with {s[rng.randint(0, 3)]}, {_result(rng)}")
        return "\n".join(lines)
    if label == "education":
        yr = rng.randint(2010, 2024)
        return rng.choice([f"{rng.choice(DEGREES)}, {rng.choice(SCHOOLS)}, {yr}", f"{rng.choice(DEGREES)}\n{rng.choice(SCHOOLS)} | {yr - 4} - {yr} | CGPA {rng.uniform(6.5, 9.8):.1f}/10",
                           f"{rng.choice(SCHOOLS)} - {rng.choice(DEGREES)} ({yr}). Coursework: {s[0]}, {s[1]}"])
    if label == "skills":
        sep = rng.choice([", ", " | ", " • ", "; "])
        return rng.choice(["", "Languages: ", "Tools: ", "Technical: "]) + sep.join(_skills(rng, rng.randint(4, 10)))
    if label == "projects":
        return rng.choice(PROJECT_T).format(title=rng.choice(PROJECT_TITLES), verb=rng.choice(VERBS), obj=rng.choice(OBJECTS), s1=s[0], s2=s[1], s3=s[2], result=_result(rng).capitalize())
    if label == "certifications":
        certs = [c[0] for c in kb.certifications()]
        return "\n".join(f"- {c} ({rng.randint(2018, 2025)})" for c in rng.sample(certs, rng.randint(1, 3)))
    if label == "achievements":
        return "\n".join("- " + rng.choice(AWARDS).format(c=rng.choice(["Smart India", "Global AI", "Open Source", "Campus"]), y=rng.randint(2015, 2025), co=rng.choice(COMPANIES), n=rng.randint(1, 5))
                         for _ in range(rng.randint(1, 2)))
    raise ValueError(label)


LABELS = ["summary", "experience", "education", "skills", "projects", "certifications", "achievements"]


def generate(n_resumes: int = 400, seed: int = 13) -> list[dict]:
    rng = random.Random(seed)
    rows = []
    for r in range(n_resumes):
        for label in LABELS:
            if label in ("certifications", "achievements") and rng.random() < 0.3:
                continue
            rows.append({"text": block(label, rng), "label": label, "group": f"resume-{r}"})
    return rows
