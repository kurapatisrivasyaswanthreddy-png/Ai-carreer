"""Stage 3: four specialist agents (market, salary, certification, mentor)."""

from __future__ import annotations

import uuid
from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy import select

from app.agents.base import AgentResult, BaseAgent
from app.ai import llm
from app.models.career import CareerRecommendation
from app.models.learning import LearningRoadmap
from app.models.user import CandidateProfile
from app.services import career as career_service
from app.services import market
from app.services.resumes import effective_parsed, latest_version_for_candidate
from app.services.skills import candidate_skill_names


# ---------------- Agent 16 ----------------
class MarketInput(BaseModel):
    days: int = Field(default=90, ge=7, le=730)


class MarketOutput(BaseModel):
    window_days: int
    jobs_analyzed: int
    top_skills: list[dict[str, Any]]
    emerging_skills: list[dict[str, Any]]
    top_titles: list[dict[str, Any]]
    source: str


class CareerMarketIntelligenceAgent(BaseAgent):
    id, number, name, stage = "agent_16_career_market_intelligence", 16, "Career Market Intelligence Agent", "specialist"
    description = "Analyses demand for skills and roles from listings stored on the platform."
    responsibilities = ["Analyze industry trends", "Identify in-demand skills", "Identify emerging roles", "Analyze opportunities", "Generate market intelligence reports"]
    input_model, output_model = MarketInput, MarketOutput
    knowledge_domains, tools = ["jobs", "skills"], ["job_statistics"]

    def execute(self, ctx, inp):
        r = market.skill_demand(ctx.db, inp.days)
        ctx.cite("db_record", f"jobs:window={inp.days}d", f"{r['jobs_analyzed']} job listings")
        if r["jobs_analyzed"] < 20:
            ctx.warn(f"Only {r['jobs_analyzed']} listings in the window; trends are not reliable.")
        return AgentResult(MarketOutput(**r), 0.9 if r["jobs_analyzed"] >= 50 else 0.5)


# ---------------- Agent 17 ----------------
class SalaryInput(BaseModel):
    role: str | None = None
    location: str | None = None
    min_experience: float | None = None
    max_experience: float | None = None


class SalaryOutput(BaseModel):
    filters: dict[str, Any]
    results: list[dict[str, Any]]
    method: str
    disclaimer: str


class SalaryIntelligenceAgent(BaseAgent):
    id, number, name, stage = "agent_17_salary_intelligence", 17, "Salary Intelligence Agent", "specialist"
    description = "Computes salary benchmarks from published ranges in stored listings, with sample sizes."
    responsibilities = ["Analyze salary benchmarks", "Compare salary ranges", "Consider location and experience", "Verify source data", "Explain salary estimates"]
    input_model, output_model = SalaryInput, SalaryOutput
    knowledge_domains, tools = ["salary"], ["salary_statistics"]

    def execute(self, ctx, inp):
        r = market.salary_benchmark(ctx.db, inp.role, inp.location, inp.min_experience, inp.max_experience)
        ctx.cite("db_record", "jobs:salary_ranges", f"{sum(x['sample_size'] for x in r['results'])} listings with salary data")
        ctx.retrieve("salary estimate methodology minimum sample size", k=1, domains=["salary"])
        usable = [x for x in r["results"] if x.get("median") is not None]
        if not usable:
            ctx.warn("Not enough salary data for these filters; no estimate is given.")
        return AgentResult(SalaryOutput(**r), 0.7 if usable else 0.4)


# ---------------- Agent 18 ----------------
class CertInput(BaseModel):
    candidate_id: uuid.UUID
    career_path: str | None = None


class CertOutput(BaseModel):
    recommendations: list[dict[str, Any]]
    held: list[str]


class CertificationIntelligenceAgent(BaseAgent):
    id, number, name, stage = "agent_18_certification_intelligence", 18, "Certification Intelligence Agent", "specialist"
    description = "Recommends certifications from official provider pages, considering skills, goals and held certifications."
    responsibilities = ["Recommend certifications", "Identify providers", "Compare prerequisites", "Retrieve official documentation", "Track completed certifications"]
    input_model, output_model = CertInput, CertOutput
    knowledge_domains, tools = ["certifications"], ["certification_catalogue"]

    def execute(self, ctx, inp):
        skills = sorted(candidate_skill_names(ctx.db, inp.candidate_id))
        path = inp.career_path
        if not path:
            top = ctx.db.scalar(select(CareerRecommendation).where(CareerRecommendation.user_id == inp.candidate_id).order_by(CareerRecommendation.fit_score.desc()).limit(1))
            path = top.career_path if top else None
            if top:
                ctx.cite("db_record", f"career_recommendations:{top.id}", f"Top career path {path}")
        rv = latest_version_for_candidate(ctx.db, inp.candidate_id)
        held = effective_parsed(rv).get("certifications", []) if rv and rv.parsed else []
        recs = market.certifications_for(skills, path, held)[:8]
        for r in recs[:3]:
            ctx.cite("external", r["official_url"], f"Official page: {r['name']}")
        ctx.warn("Exam fees and formats change; check the official page before registering.")
        return AgentResult(CertOutput(recommendations=recs, held=held), 0.8 if recs else 0.5)


# ---------------- Agent 19 ----------------
class MentorInput(BaseModel):
    candidate_id: uuid.UUID
    question: str | None = Field(default=None, max_length=1000)


class MentorOutput(BaseModel):
    answer: str
    next_steps: list[str]
    goals: list[str]
    sources: list[dict[str, Any]]
    generated_by: str


class CareerMentorAgent(BaseAgent):
    id, number, name, stage = "agent_19_career_mentor", 19, "Career Mentor Agent", "specialist"
    description = "Understands goals and progress and gives personalised next steps grounded in the candidate's data and knowledge sources."
    responsibilities = ["Understand candidate goals", "Track career progress", "Generate personalized guidance", "Suggest next steps", "Adapt recommendations"]
    input_model, output_model = MentorInput, MentorOutput
    knowledge_domains = ["resume", "careers", "learning", "certifications", "interviews", "jobs"]
    tools = ["rag_retrieval", "readiness", "optional_llm"]
    required_output_fields = ["answer"]

    def execute(self, ctx, inp):
        profile = ctx.db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == inp.candidate_id))
        readiness = career_service.readiness(ctx.db, inp.candidate_id)
        ctx.cite("computation", "formula:readiness-v1", f"Readiness {readiness['score']}")
        goals = (profile.target_roles if profile else []) or []
        next_steps = list(readiness["missing_inputs"])
        top = ctx.db.scalar(select(CareerRecommendation).where(CareerRecommendation.user_id == inp.candidate_id).order_by(CareerRecommendation.fit_score.desc()).limit(1))
        if top and top.missing_skills:
            next_steps.append(f"Build {', '.join(top.missing_skills[:3])} to strengthen your fit for {top.career_path}.")
        rm = ctx.db.scalar(select(LearningRoadmap).where(LearningRoadmap.user_id == inp.candidate_id, LearningRoadmap.status == "active").limit(1))
        if rm:
            p = career_service.roadmap_progress(ctx.db, rm.id)
            next_steps.append(f"Continue your {rm.target_role} roadmap ({p['percent']}% complete).")
        question = inp.question or f"What should I do next to progress toward {goals[0] if goals else 'my target role'}?"
        hits = ctx.retrieve(question, k=4)
        sources = [{"title": h["source"]["title"], "heading": h["heading"], "path": h["source"]["path"], "version": h["source"]["version"], "excerpt": h["content"][:300]} for h in hits]

        context = "\n\n".join(f"[{i + 1}] {h['content']}" for i, h in enumerate(hits))
        facts = f"Readiness score: {readiness['score']}/100. Goals: {', '.join(goals) or 'not set'}. Suggested next steps: {'; '.join(next_steps) or 'none'}."
        answer = llm.complete(
            "You are a careful career mentor. Answer using ONLY the numbered context and the candidate facts. Cite context as [n]. If the context does not answer the question, say so.",
            f"Candidate facts: {facts}\n\nContext:\n{context}\n\nQuestion: {question}",
        )
        generated_by = "llm:" + (llm.get_settings().llm_model or "") if answer else "extractive"
        if not answer:
            lines = [facts]
            for i, h in enumerate(hits[:3]):
                lines.append(f"[{i + 1}] {h['heading'] + ': ' if h['heading'] else ''}{h['content'][:350]}")
            if not hits:
                lines.append("No relevant knowledge sources were found for this question.")
            answer = "\n\n".join(lines)
        return AgentResult(MentorOutput(answer=answer, next_steps=next_steps, goals=goals, sources=sources, generated_by=generated_by), 0.75 if hits else 0.45)


SPECIALIST_AGENTS = [CareerMarketIntelligenceAgent, SalaryIntelligenceAgent, CertificationIntelligenceAgent, CareerMentorAgent]
