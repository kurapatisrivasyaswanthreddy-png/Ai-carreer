"""Resume parsing: section detection, contact details, education, experience, projects, certifications, skills.

Section detection uses heading keywords first. Text blocks that are not under a recognised heading are labelled by
the trained section classifier when one is deployed in the model registry (see app/training), otherwise left as
"other". All extracted values carry the source text they came from so candidates can check and correct them.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from app.ai.skills import extract_skills

SECTION_HEADINGS: dict[str, list[str]] = {
    "summary": ["summary", "professional summary", "profile", "objective", "career objective", "about me", "about"],
    "experience": ["experience", "work experience", "professional experience", "employment history", "employment", "work history", "internships", "internship"],
    "education": ["education", "academic background", "academics", "qualifications", "educational qualifications"],
    "skills": ["skills", "technical skills", "core skills", "key skills", "skills & tools", "technologies", "tools", "competencies", "tech stack"],
    "projects": ["projects", "academic projects", "personal projects", "key projects", "project experience"],
    "certifications": ["certifications", "certificates", "licenses", "licenses & certifications", "courses", "training"],
    "achievements": ["achievements", "awards", "honors", "honours", "accomplishments", "awards & achievements"],
    "contact": ["contact", "contact information", "personal details"],
    "languages": ["languages"],
    "interests": ["interests", "hobbies"],
}
_HEADING_LOOKUP = {h: sec for sec, hs in SECTION_HEADINGS.items() for h in hs}
REQUIRED_SECTIONS = ["contact", "summary", "skills", "experience", "education", "projects"]

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}")
URL_RE = re.compile(r"(?:https?://)?(?:www\.)?(linkedin\.com/in/[\w-]+|github\.com/[\w-]+)", re.I)
MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
DATE_TOKEN = r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?(?:\d{1,2}/)?(?:19|20)\d{2}"
RANGE_RE = re.compile(rf"({DATE_TOKEN})\s*(?:-|–|—|to)\s*({DATE_TOKEN}|present|current|now|till date|ongoing)", re.I)
DEGREE_RE = re.compile(
    r"\b(ph\.?d|doctorate|m\.?tech|m\.?e\b|m\.?sc|m\.?s\b|mba|m\.?c\.?a|master(?:'s)?|b\.?tech|b\.?e\b|b\.?sc|b\.?s\b|b\.?c\.?a|b\.?com|bachelor(?:'s)?|diploma|associate degree|high school|12th|10th|hsc|ssc)\b",
    re.I,
)
DEGREE_LEVEL = [
    ("doctorate", r"ph\.?d|doctorate"),
    ("master", r"m\.?tech|m\.?e\b|m\.?sc|m\.?s\b|mba|m\.?c\.?a|master"),
    ("bachelor", r"b\.?tech|b\.?e\b|b\.?sc|b\.?s\b|b\.?c\.?a|b\.?com|bachelor"),
    ("diploma", r"diploma|associate"),
    ("secondary", r"high school|12th|10th|hsc|ssc"),
]
QUANT_RE = re.compile(r"\b\d+(?:\.\d+)?\s*(?:%|percent|x\b|k\b|users|customers|clients|hours|ms\b|seconds|million|lakh|crore)", re.I)
ACTION_VERBS = {
    "built", "developed", "designed", "implemented", "led", "created", "improved", "reduced", "increased", "launched",
    "automated", "optimized", "optimised", "managed", "delivered", "migrated", "deployed", "analyzed", "analysed",
    "architected", "mentored", "coordinated", "established", "streamlined", "engineered", "trained", "integrated",
}


def _heading_of(line: str) -> str | None:
    clean = re.sub(r"[^a-z& ]", "", line.lower()).strip()
    if not clean or len(clean) > 40:
        return None
    if clean in _HEADING_LOOKUP:
        return _HEADING_LOOKUP[clean]
    # "WORK EXPERIENCE:" or "Skills -" style headings
    for h, sec in _HEADING_LOOKUP.items():
        if clean.startswith(h) and len(clean) <= len(h) + 3:
            return sec
    return None


def split_sections(text: str, classifier=None) -> dict[str, str]:
    sections: dict[str, list[str]] = {}
    current = "header"
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        sec = _heading_of(line)
        if sec:
            current = sec
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(line)
    out = {k: "\n".join(v) for k, v in sections.items() if v}

    # Unlabelled header content beyond the first few lines may hide unheaded sections.
    if classifier is not None and "header" in out:
        lines = out["header"].splitlines()
        keep, rest = lines[:4], lines[4:]
        out["header"] = "\n".join(keep)
        for block in _blocks(rest):
            label = classifier(block)
            if label and label not in ("contact", "other"):
                out[label] = (out.get(label, "") + "\n" + block).strip()
            else:
                out["header"] += "\n" + block
    return out


def _blocks(lines: list[str], size: int = 3) -> list[str]:
    return ["\n".join(lines[i:i + size]) for i in range(0, len(lines), size)]


def _parse_date(token: str, end: bool = False) -> date | None:
    token = token.lower().strip()
    if token in {"present", "current", "now", "till date", "ongoing"}:
        return date.today()
    year = re.search(r"(19|20)\d{2}", token)
    if not year:
        return None
    month = 12 if end else 1
    m = re.match(r"([a-z]{3})", token)
    if m and m.group(1) in MONTHS:
        month = MONTHS[m.group(1)]
    slash = re.match(r"(\d{1,2})/", token)
    if slash and 1 <= int(slash.group(1)) <= 12:
        month = int(slash.group(1))
    return date(int(year.group(0)), month, 1)


def date_ranges(text: str) -> list[dict[str, Any]]:
    out = []
    for m in RANGE_RE.finditer(text):
        start, end = _parse_date(m.group(1)), _parse_date(m.group(2), end=True)
        if start and end and end >= start:
            out.append({"start": start.isoformat(), "end": end.isoformat(), "text": m.group(0),
                        "months": (end.year - start.year) * 12 + end.month - start.month + 1})
    return out


def _merged_months(ranges: list[dict[str, Any]]) -> int:
    """Total months covered by possibly overlapping ranges."""
    spans = sorted((date.fromisoformat(r["start"]), date.fromisoformat(r["end"])) for r in ranges)
    total, cur_s, cur_e = 0, None, None
    for s, e in spans:
        if cur_e is None or s > cur_e:
            if cur_e is not None:
                total += (cur_e.year - cur_s.year) * 12 + cur_e.month - cur_s.month + 1
            cur_s, cur_e = s, e
        elif e > cur_e:
            cur_e = e
    if cur_e is not None:
        total += (cur_e.year - cur_s.year) * 12 + cur_e.month - cur_s.month + 1
    return total


def _entries(section_text: str) -> list[str]:
    """Split a section into entries on bullet/blank boundaries, keeping it simple and explainable."""
    entries, cur = [], []
    for line in section_text.splitlines():
        if RANGE_RE.search(line) and cur:
            entries.append("\n".join(cur))
            cur = []
        cur.append(line)
    if cur:
        entries.append("\n".join(cur))
    return entries


def _guess_name(header: str, email: str | None) -> str | None:
    for line in header.splitlines()[:5]:
        clean = line.strip()
        if EMAIL_RE.search(clean) or any(ch.isdigit() for ch in clean) or len(clean) > 50:
            continue
        words = clean.replace(",", " ").split()
        if 2 <= len(words) <= 4 and all(w[:1].isalpha() and w[:1].isupper() for w in words):
            return " ".join(words)
    if email:
        local = email.split("@")[0]
        parts = [p for p in re.split(r"[._-]", local) if p.isalpha()]
        if len(parts) >= 2:
            return " ".join(p.capitalize() for p in parts[:3])
    return None


def parse_resume(text: str, classifier=None) -> dict[str, Any]:
    sections = split_sections(text, classifier)
    header = sections.get("header", "") + "\n" + sections.get("contact", "")

    email_m = EMAIL_RE.search(text)
    email = email_m.group(0) if email_m else None
    phone = None
    for m in PHONE_RE.finditer(header if header.strip() else text[:500]):
        digits = re.sub(r"\D", "", m.group(0))
        if 10 <= len(digits) <= 13 and not re.fullmatch(r"(19|20)\d{2}(19|20)\d{2}", digits[:8]):
            phone = m.group(0).strip()
            break
    links = sorted({m.group(1).lower() for m in URL_RE.finditer(text)})

    # Skills across all sections; skills-section hits get higher confidence.
    skill_hits: dict[str, Any] = {}
    for sec_name, sec_text in sections.items():
        for name, hit in extract_skills(sec_text, sec_name).items():
            if name in skill_hits:
                skill_hits[name].count += hit.count
                skill_hits[name].sections |= hit.sections
            else:
                skill_hits[name] = hit

    exp_text = sections.get("experience", "")
    exp_ranges = date_ranges(exp_text)
    experience = []
    for entry in _entries(exp_text) if exp_text else []:
        lines = entry.splitlines()
        rng = date_ranges(entry)
        experience.append({
            "title_line": lines[0][:200],
            "dates": rng[0]["text"] if rng else None,
            "months": rng[0]["months"] if rng else None,
            "bullets": [ln.lstrip("-•*· ").strip() for ln in lines[1:] if ln.strip()][:12],
        })

    edu_text = sections.get("education", "")
    education = []
    for line in edu_text.splitlines():
        if DEGREE_RE.search(line):
            year = re.findall(r"(?:19|20)\d{2}", line)
            education.append({"text": line[:250], "degree": DEGREE_RE.search(line).group(0), "year": year[-1] if year else None})
    highest = None
    lowered_edu = (edu_text or text).lower()
    for level, pat in DEGREE_LEVEL:
        if re.search(rf"\b(?:{pat})", lowered_edu):
            highest = level
            break

    projects = [e for e in re.split(r"\n(?=[A-Z][^\n]{2,80}$)", sections.get("projects", ""), flags=re.M) if e.strip()]
    certifications = [ln.lstrip("-•*· ").strip() for ln in sections.get("certifications", "").splitlines() if ln.strip()]
    achievements = [ln.lstrip("-•*· ").strip() for ln in sections.get("achievements", "").splitlines() if ln.strip()]

    all_bullets = [b for e in experience for b in e["bullets"]] + [ln for p in projects for ln in p.splitlines()]
    quantified = [b for b in all_bullets if QUANT_RE.search(b)]
    action_led = [b for b in all_bullets if b.split()[:1] and b.split()[0].lower().strip(",.") in ACTION_VERBS]

    return {
        "name": _guess_name(sections.get("header", ""), email),
        "email": email,
        "phone": phone,
        "links": links,
        "sections_found": sorted(k for k in sections if k != "header"),
        "summary": sections.get("summary", "")[:1500] or None,
        "skills": [
            {"name": h.name, "category": h.category, "evidence": h.evidence, "confidence": h.confidence, "sections": sorted(h.sections)}
            for h in sorted(skill_hits.values(), key=lambda h: (-h.confidence, h.name))
        ],
        "experience": experience,
        "experience_months": _merged_months(exp_ranges),
        "education": education,
        "highest_education": highest,
        "projects": [p.strip()[:600] for p in projects][:10],
        "certifications": certifications[:20],
        "achievements": achievements[:20],
        "tools": sorted(h.name for h in skill_hits.values() if h.category in {"tool", "devops", "cloud"}),
        "stats": {
            "word_count": len(text.split()),
            "bullet_count": len(all_bullets),
            "quantified_bullets": len(quantified),
            "action_verb_bullets": len(action_led),
        },
    }
