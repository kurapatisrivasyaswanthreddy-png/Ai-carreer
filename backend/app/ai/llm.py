"""Optional LLM through any OpenAI-compatible endpoint (e.g. local Ollama at http://localhost:11434/v1).

Disabled unless LLM_BASE_URL and LLM_MODEL are set. Callers must work without it; when used, the prompt contains
only retrieved, cited context and the answer is labelled as LLM-generated.
"""

from __future__ import annotations

import httpx

from app.core.config import get_settings


def available() -> bool:
    s = get_settings()
    return bool(s.llm_base_url and s.llm_model)


def complete(system: str, user: str, max_tokens: int = 500) -> str | None:
    s = get_settings()
    if not available():
        return None
    headers = {"Authorization": f"Bearer {s.llm_api_key}"} if s.llm_api_key else {}
    try:
        r = httpx.post(f"{s.llm_base_url.rstrip('/')}/chat/completions", headers=headers, timeout=60, json={
            "model": s.llm_model, "max_tokens": max_tokens, "temperature": 0.2,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        })
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"].strip()
    except (httpx.HTTPError, KeyError, IndexError, ValueError):
        return None
