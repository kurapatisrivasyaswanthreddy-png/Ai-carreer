"""Skill extraction by taxonomy phrase matching.

Every canonical skill and alias is compiled into a whole-token regular expression. A match yields the canonical
skill, the exact text span as evidence, and a confidence that is higher when the skill appears in a skills section
or more than once. This is the rule-based baseline for the skill-extraction benchmark.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import lru_cache

from app.ai.knowledge import skills

# Aliases that are ordinary English words or too ambiguous unless in a skills list.
_AMBIGUOUS = {"r", "c", "go", "rest", "node", "spark", "express", "cloud", "ts", "tf", "ml", "py", "js", "ux", "rails", "spring", "torch", "dart", "mongo", "vue", "ruby", "swift", "excel", "kafka", "airflow", "hive", "tableau", "ansible", "redis"}
_SAFE_CONTEXT = {"skills", "technical skills", "tools"}


@dataclass
class SkillHit:
    name: str
    category: str
    evidence: str
    count: int = 1
    sections: set[str] = field(default_factory=set)

    @property
    def confidence(self) -> float:
        base = 0.7
        if self.sections & _SAFE_CONTEXT:
            base += 0.2
        if self.count > 1:
            base += 0.1
        return round(min(base, 0.99), 2)


def _pattern(term: str) -> str:
    escaped = re.escape(term.lower())
    return rf"(?<![a-z0-9+#]){escaped}(?![a-z0-9+#])"


@lru_cache
def _compiled() -> list[tuple[re.Pattern, str, str, bool]]:
    out = []
    for name, category, _hours, aliases, _related in skills():
        for term in [name, *aliases]:
            ambiguous = term.lower() in _AMBIGUOUS
            out.append((re.compile(_pattern(term), re.IGNORECASE), name, category, ambiguous))
    # Longer terms first, so "react native" is preferred over "react".
    out.sort(key=lambda t: -len(t[0].pattern))
    return out


def extract_skills(text: str, section: str = "body") -> dict[str, SkillHit]:
    hits: dict[str, SkillHit] = {}
    if not text:
        return hits
    lowered = text.lower()
    consumed: list[tuple[int, int]] = []
    for pattern, name, category, ambiguous in _compiled():
        for m in pattern.finditer(lowered):
            span = m.span()
            if any(s <= span[0] < e or s < span[1] <= e for s, e in consumed):
                continue
            if ambiguous:
                # Single letters / common words count only in a skills-like list context or with a capitalised form.
                original = text[span[0]:span[1]]
                in_list = section in _SAFE_CONTEXT or _looks_like_list(lowered, span)
                if not in_list and not (original.isupper() or original[:1].isupper() and len(original) > 2):
                    continue
                if len(original) == 1 and not in_list:
                    continue
            consumed.append(span)
            start = max(0, span[0] - 40)
            evidence = text[start:span[1] + 40].replace("\n", " ").strip()
            if name in hits:
                hits[name].count += 1
                hits[name].sections.add(section)
            else:
                hits[name] = SkillHit(name=name, category=category, evidence=evidence, sections={section})
    return hits


def _looks_like_list(lowered: str, span: tuple[int, int]) -> bool:
    window = lowered[max(0, span[0] - 3):span[1] + 3]
    return any(sep in window for sep in (",", "|", "•", "/", ";", "·")) or window.strip().startswith(("-", "*"))


def extract_skill_names(text: str) -> list[str]:
    return sorted(extract_skills(text, "skills").keys())
