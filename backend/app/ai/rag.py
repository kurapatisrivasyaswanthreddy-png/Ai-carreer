"""Retrieval-augmented knowledge: ingestion, chunking, embedding, versioning and permission-filtered retrieval."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

import yaml
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.ai import knowledge as kb
from app.ai.embeddings import embed, embed_one, model_version
from app.ai.vector_store import search
from app.core.config import get_settings
from app.models.training import KnowledgeChunk, KnowledgeDocument

DOMAIN_AGENTS: dict[str, list[str]] = {
    "skills": ["agent_01_resume_intelligence", "agent_03_semantic_matching", "agent_04_skill_gap", "agent_06_learning_roadmap", "agent_16_career_market_intelligence"],
    "careers": ["agent_05_career_path", "agent_19_career_mentor", "agent_16_career_market_intelligence"],
    "learning": ["agent_06_learning_roadmap", "agent_19_career_mentor"],
    "certifications": ["agent_18_certification_intelligence", "agent_06_learning_roadmap", "agent_19_career_mentor"],
    "interviews": ["agent_07_interview_intelligence", "agent_19_career_mentor"],
}
CHIEF = "agent_20_chief_orchestrator"


def _agents_for_domain(domain: str) -> set[str]:
    """Agents declaring this knowledge domain (their class `knowledge_domains`) may read it."""
    from app.agents.registry import all_agents

    return {a.id for a in all_agents().values() if domain in a.knowledge_domains}


def _front_matter(text: str) -> tuple[dict[str, Any], str]:
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            return yaml.safe_load(text[3:end]) or {}, text[end + 4:]
    return {}, text


def chunk_markdown(body: str, max_words: int = 180) -> list[tuple[str | None, str]]:
    chunks: list[tuple[str | None, str]] = []
    heading = None
    buf: list[str] = []

    def flush():
        text = " ".join(" ".join(buf).split())
        if not text:
            return
        words = text.split()
        for i in range(0, len(words), max_words - 30):  # 30-word overlap
            chunks.append((heading, " ".join(words[i:i + max_words])))
            if i + max_words >= len(words):
                break

    for line in body.splitlines():
        m = re.match(r"^#{1,6}\s+(.*)", line)
        if m:
            flush()
            buf = []
            heading = m.group(1).strip()
        else:
            buf.append(line)
    flush()
    return chunks


def _structured_documents() -> list[dict[str, Any]]:
    """Render structured knowledge files as text documents so they are retrievable too."""
    docs = []
    lines = [f"{n} ({c}). Also known as: {', '.join(a) or 'n/a'}. Related: {', '.join(r) or 'n/a'}. Typical learning time: {h} hours."
             for n, c, h, a, r in kb.skills()]
    docs.append({"domain": "skills", "title": "Skill taxonomy", "path": "skills/taxonomy.py", "license": "CC BY 4.0 (project-authored)",
                 "chunks": [(None, " ".join(lines[i:i + 8])) for i in range(0, len(lines), 8)]})
    docs.append({"domain": "careers", "title": "Career paths", "path": "careers/career_paths.py", "license": "CC BY 4.0 (project-authored)",
                 "chunks": [(p["name"], f"{p['name']}: {p['summary']} Core skills: {', '.join(p['core'])}. Supporting skills: {', '.join(p['supporting'])}. Typical progression: {' → '.join(p['progression'])}.") for p in kb.career_paths()]})
    docs.append({"domain": "certifications", "title": "Certifications", "path": "certifications/certifications.py", "license": "Facts from official provider pages",
                 "chunks": [(n, f"{n} by {p}. Skills: {', '.join(s)}. Level: {lv}. Recommended experience: {exp}. Relevant for: {', '.join(cp)}. Official page: {u}") for n, p, u, s, lv, exp, cp in kb.certifications()]})
    docs.append({"domain": "learning", "title": "Learning resources", "path": "learning/resources.py", "license": "Links to publisher pages",
                 "chunks": [(s, f"To learn {s}: {t} from {p} ({ty}, {lv}) at {u}") for s, t, u, p, ty, lv in kb.resources()]})
    return docs


def ingest_all(db: Session) -> dict[str, Any]:
    """Ingest every knowledge file. Unchanged documents are skipped; changed ones get a new version."""
    root = Path(get_settings().knowledge_dir)
    report = {"ingested": [], "unchanged": [], "embedding_model": model_version()}
    pending = []
    for md in sorted(root.rglob("*.md")):
        meta, body = _front_matter(md.read_text(encoding="utf-8"))
        rel = md.relative_to(root).as_posix()
        domain = rel.split("/")[0]
        pending.append({
            "domain": domain, "title": meta.get("title", md.stem), "path": rel, "license": meta.get("license", "unspecified"),
            "allowed": meta.get("allowed_agents") or DOMAIN_AGENTS.get(domain, []), "url": meta.get("source_url"),
            "chunks": chunk_markdown(body),
        })
    for d in _structured_documents():
        d["allowed"] = DOMAIN_AGENTS.get(d["domain"], [])
        d["url"] = None
        pending.append(d)

    for d in pending:
        content = "\n".join(f"{h or ''}\n{c}" for h, c in d["chunks"])
        digest = hashlib.sha256((content + "|" + model_version()).encode()).hexdigest()
        current = db.scalar(select(KnowledgeDocument).where(KnowledgeDocument.domain == d["domain"], KnowledgeDocument.source_path == d["path"], KnowledgeDocument.is_current.is_(True)))
        if current and current.sha256 == digest:
            report["unchanged"].append(d["path"])
            continue
        version = 1
        if current:
            version = current.version + 1
            db.execute(update(KnowledgeDocument).where(KnowledgeDocument.id == current.id).values(is_current=False))
            db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == current.id).delete()
        allowed = sorted(set(d["allowed"]) | _agents_for_domain(d["domain"]) | {CHIEF})
        doc = KnowledgeDocument(domain=d["domain"], title=d["title"], source_path=d["path"], source_url=d.get("url"), license=d["license"],
                                version=version, sha256=digest, allowed_agents=allowed, chunk_count=len(d["chunks"]),
                                metadata_={"embedding_model": model_version()})
        db.add(doc)
        db.flush()
        vectors = embed([f"{h}. {c}" if h else c for h, c in d["chunks"]])
        for i, ((heading, text), vec) in enumerate(zip(d["chunks"], vectors)):
            db.add(KnowledgeChunk(document_id=doc.id, domain=d["domain"], position=i, heading=heading, content=text, embedding=vec.tolist()))
        report["ingested"].append({"path": d["path"], "version": version, "chunks": len(d["chunks"])})
    db.commit()
    return report


def retrieve(db: Session, agent_id: str, query: str, k: int = 4, domains: list[str] | None = None) -> list[dict[str, Any]]:
    """Semantic search restricted to current documents the agent is allowed to read, with source attribution."""
    where = "document_id IN (SELECT id FROM knowledge_documents WHERE is_current AND allowed_agents ? :agent)"
    params: dict[str, Any] = {"agent": agent_id}
    if domains:
        where += " AND domain = ANY(:domains)"
        params["domains"] = domains
    rows = search(db, "knowledge_chunks", embed_one(query), k=k, where=where, params=params, columns="id, document_id, domain, heading, content")
    if not rows:
        return []
    docs = {d.id: d for d in db.scalars(select(KnowledgeDocument).where(KnowledgeDocument.id.in_({r.document_id for r, _ in rows})))}
    return [{
        "content": r.content, "heading": r.heading, "domain": r.domain, "similarity": round(sim, 4),
        "source": {"document_id": str(r.document_id), "title": docs[r.document_id].title, "path": docs[r.document_id].source_path,
                   "version": docs[r.document_id].version, "license": docs[r.document_id].license, "url": docs[r.document_id].source_url},
    } for r, sim in rows]
