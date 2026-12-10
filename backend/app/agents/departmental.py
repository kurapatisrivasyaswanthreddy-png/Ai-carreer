"""Stage 1: ten departmental agents. Each wraps a domain service and cites the records it used."""

from __future__ import annotations

import uuid
from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.agents.base import AgentContext, AgentError, AgentResult, BaseAgent
from app.ai.embeddings import model_version
from app.ai.vector_store import search
from app.models.application import Application, ApplicationStatus
from app.models.interview import InterviewSession
from app.models.job import Job, JobMatch, JobSkill, JobStatus, VerificationStatus
from app.models.resume import Resume, ResumeVersion
from app.models.user import User
from app.services import applications as app_service
from app.services import career as career_service
from app.services import interviews as interview_service
from app.services import jobs as job_service
from app.services import matching as matching_service
from app.services import resumes as resume_service
from app.services.skills import candidate_skill_names


class CandidateInput(BaseModel):
    candidate_id: uuid.UUID


def _candidate_resume(ctx: AgentContext, candidate_id: uuid.UUID) -> ResumeVersion:
    rv = resume_service.latest_version_for_candidate(ctx.db, candidate_id)
    if rv is None or rv.parsed is None:
        raise AgentError("The candidate has no analysed resume")
    ctx.cite("db_record", f"resume_versions:{rv.id}", f"Resume version {rv.version}")
    return rv


# ---------------- Agent 1 ----------------
class ResumeInput(BaseModel):
    resume_version_id: uuid.UUID


class ResumeOutput(BaseModel):
    resume_version_id: uuid.UUID
    parsed: dict[str, Any]
    score: float
    completeness: float
    components: list[dict[str, Any]]
    missing_sections: list[str]
    recommendations: list[str]
    guidance: list[dict[str, Any]] = []
    disclaimer: str


class ResumeIntelligenceAgent(BaseAgent):
    id, number, name, stage = "agent_01_resume_intelligence", 1, "Resume Intelligence Agent", "departmental"
    description = "Parses resumes, extracts skills/qualifications/experience, scores completeness and recommends improvements."
    responsibilities = ["Parse resumes", "Extract skills and qualifications", "Identify experience", "Detect missing sections", "Evaluate completeness", "Generate improvement recommendations", "Return structured analysis"]
    input_model, output_model = ResumeInput, ResumeOutput
    knowledge_domains, tools = ["resume", "skills"], ["document_text_extraction", "resume_parser", "skill_matcher", "section_classifier", "resume_scorer", "embeddings"]
    requires_ml_model = True
    required_output_fields = ["parsed", "components"]

    def execute(self, ctx, inp):
        rv = ctx.db.get(ResumeVersion, inp.resume_version_id)
        if rv is None:
            raise AgentError("Resume version not found")
        result = resume_service.analyze(ctx.db, rv)
        ctx.db.commit()
        a = result["analysis"]
        ctx.cite("db_record", f"resume_versions:{rv.id}", f"Uploaded file {rv.original_filename} (sha256 {rv.sha256[:12]}…)")
        ctx.cite("computation", "formula:resume-score-v1", "Rule-based explainable score", components=len(a["components"]))
        guidance = []
        for tip in a["recommendations"][:3]:
            hits = ctx.retrieve(tip, k=1, domains=["resume"])
            if hits:
                guidance.append({"recommendation": tip, "guideline": hits[0]["content"][:400], "source": hits[0]["source"]["title"]})
        parsed = result["parsed"]
        conf = 0.5 + 0.4 * (a["completeness"] / 100) + (0.1 if parsed.get("skills") else 0)
        if not parsed.get("skills"):
            ctx.warn("No recognised skills were extracted; check the resume text or add skills manually.")
        return AgentResult(ResumeOutput(resume_version_id=rv.id, parsed=parsed, score=a["score"], completeness=a["completeness"], components=a["components"],
                                        missing_sections=a["missing_sections"], recommendations=a["recommendations"], guidance=guidance, disclaimer=a["disclaimer"]), conf)


# ---------------- Agent 2 ----------------
class DiscoveryInput(BaseModel):
    candidate_id: uuid.UUID | None = None
    query: str | None = None
    location: str | None = None
    remote: bool | None = None
    limit: int = Field(default=20, ge=1, le=100)


class DiscoveryOutput(BaseModel):
    jobs: list[dict[str, Any]]
    expired_closed: int
    total_open: int
    strategy: str


class JobDiscoveryAgent(BaseAgent):
    id, number, name, stage = "agent_02_job_discovery", 2, "Job Discovery Agent", "departmental"
    description = "Finds relevant open jobs by skills and filters, expires old listings, checks sources and duplicates."
    responsibilities = ["Discover relevant jobs", "Search by skills and qualifications", "Filter by location", "Check expired listings", "Verify sources", "Detect duplicate listings", "Recommend opportunities"]
    input_model, output_model = DiscoveryInput, DiscoveryOutput
    knowledge_domains, tools = ["jobs"], ["job_search", "vector_search", "duplicate_detector", "remotive_importer"]
    required_output_fields = []

    def execute(self, ctx, inp):
        expired = job_service.expire_jobs(ctx.db)
        ctx.db.commit()
        ctx.cite("computation", "query:open_jobs", "Search over open, unexpired job listings", query=inp.query, location=inp.location, remote=inp.remote)
        base = job_service.search_query(q=inp.query, location=inp.location, remote=inp.remote)
        open_jobs = ctx.db.scalars(base).unique().all()
        total = len(open_jobs)
        strategy = "filters only"
        ranked: list[tuple[Job, float | None]] = [(j, None) for j in open_jobs]
        if inp.candidate_id:
            rv = resume_service.latest_version_for_candidate(ctx.db, inp.candidate_id)
            if rv is not None and rv.embedding is not None:
                ids = [str(j.id) for j in open_jobs]
                if ids:
                    hits = search(ctx.db, "jobs", rv.embedding, k=min(inp.limit * 3, len(ids)), where="id = ANY(CAST(:ids AS uuid[]))", params={"ids": ids})
                    by_id = {j.id: j for j in open_jobs}
                    ranked = [(by_id[r.id], sim) for r, sim in hits if r.id in by_id]
                    strategy = f"semantic similarity to resume ({model_version()}) within filtered open jobs"
                    ctx.cite("db_record", f"resume_versions:{rv.id}", "Resume embedding used for discovery")
        out = []
        hashes: dict[str, str] = {}
        for job, sim in ranked[: inp.limit]:
            dup_of = hashes.get(job.content_hash)
            hashes.setdefault(job.content_hash, str(job.id))
            flags = []
            if job.verification_status == VerificationStatus.FLAGGED:
                flags.append("flagged for review (possible discriminatory wording)")
            if job.verification_status == VerificationStatus.UNVERIFIED:
                flags.append("unverified source")
            if dup_of:
                flags.append(f"duplicate of {dup_of}")
            out.append({"job_id": str(job.id), "title": job.title, "company": job.company_name, "location": job.location, "is_remote": job.is_remote,
                        "source": job.source, "source_url": job.source_url, "verification_status": job.verification_status.value,
                        "similarity": round(sim, 4) if sim is not None else None, "deadline": job.application_deadline.isoformat() if job.application_deadline else None,
                        "skills": [js.skill.name for js in job.skills], "flags": flags})
            ctx.cite("db_record", f"jobs:{job.id}", f"{job.title} at {job.company_name} (source: {job.source})")
        if not out:
            ctx.warn("No open jobs matched. Jobs come only from recruiters on the platform or imported public sources; none are fabricated.")
        return AgentResult(DiscoveryOutput(jobs=out, expired_closed=expired, total_open=total, strategy=strategy), 0.8 if out else 0.5)


# ---------------- Agent 3 ----------------
class MatchInput(BaseModel):
    candidate_id: uuid.UUID
    job_ids: list[uuid.UUID] | None = None
    limit: int = Field(default=20, ge=1, le=100)


class MatchOutput(BaseModel):
    matches: list[dict[str, Any]]
    formula: str
    embedding_model: str
    disclaimer: str


class SemanticMatchingAgent(BaseAgent):
    id, number, name, stage = "agent_03_semantic_matching", 3, "Semantic Job Matching Agent", "departmental"
    description = "Embeds resume and jobs, computes semantic similarity, skill coverage and experience relevance, ranks and explains."
    responsibilities = ["Generate embeddings", "Calculate semantic similarity", "Calculate skill coverage", "Evaluate experience relevance", "Rank jobs", "Explain compatibility"]
    input_model, output_model = MatchInput, MatchOutput
    knowledge_domains, tools = ["skills"], ["sentence_transformers", "cosine_similarity", "skill_coverage", "ranker"]
    required_output_fields = ["formula"]

    def execute(self, ctx, inp):
        from app.ai.matching import DISCLAIMER

        _candidate_resume(ctx, inp.candidate_id)
        try:
            matches = matching_service.match_candidate(ctx.db, inp.candidate_id, inp.job_ids, inp.limit)
        except matching_service.MissingResume as exc:
            raise AgentError(str(exc)) from None
        ctx.db.commit()
        for m in matches:
            ctx.cite("db_record", f"jobs:{m['job_id']}", m["title"])
        ctx.cite("computation", "formula:matching-v1", "50% semantic + 30% skill coverage + 20% experience")
        if not matches:
            ctx.warn("No open jobs to match against.")
        return AgentResult(MatchOutput(matches=matches, formula="0.5*semantic_similarity + 0.3*skill_coverage + 0.2*experience_relevance",
                                       embedding_model=model_version(), disclaimer=DISCLAIMER), 0.85 if model_version() != "hashing-v1" else 0.55)


# ---------------- Agent 4 ----------------
class GapInput(BaseModel):
    candidate_id: uuid.UUID
    job_id: uuid.UUID | None = None
    career_path: str | None = None


class GapOutput(BaseModel):
    target: dict[str, Any]
    matching: list[str]
    partial: list[str]
    missing: list[str]
    critical_missing: list[str]
    required_coverage: float | None
    preferred_coverage: float | None
    overall_coverage: float | None
    total_learning_hours: float
    prioritised_gaps: list[dict[str, Any]]
    skills: list[dict[str, Any]]


class SkillGapAgent(BaseAgent):
    id, number, name, stage = "agent_04_skill_gap", 4, "Skill Gap Intelligence Agent", "departmental"
    description = "Compares candidate and target skills, classifies matching/partial/missing, prioritises and estimates effort."
    responsibilities = ["Compare candidate and job skills", "Identify missing skills", "Identify partial matches", "Classify priorities", "Estimate learning effort", "Generate reports"]
    input_model, output_model = GapInput, GapOutput
    knowledge_domains, tools = ["skills"], ["skill_taxonomy", "gap_classifier"]
    required_output_fields = ["skills"]

    def execute(self, ctx, inp):
        if not inp.job_id and not inp.career_path:
            raise AgentError("A job_id or career_path is required")
        gap = career_service.gap_for_target(ctx.db, inp.candidate_id, inp.job_id, inp.career_path)
        if inp.job_id:
            ctx.cite("db_record", f"jobs:{inp.job_id}", gap["target"]["name"])
        else:
            ctx.cite("knowledge", f"career_paths:{inp.career_path}", "Career path definition")
        ctx.cite("db_record", f"candidate_skills:{inp.candidate_id}", f"{gap['candidate_skill_count']} candidate skills")
        if gap["candidate_skill_count"] == 0:
            ctx.warn("The candidate has no recorded skills; analyse a resume first.")
        gap.pop("candidate_skill_count")
        return AgentResult(GapOutput(**gap), 0.85)


# ---------------- Agent 5 ----------------
class CareerOutput(BaseModel):
    recommendations: list[dict[str, Any]]


class CareerPathAgent(BaseAgent):
    id, number, name, stage = "agent_05_career_path", 5, "Career Path Recommendation Agent", "departmental"
    description = "Recommends career paths with transparent fit scores, reasons and progression."
    responsibilities = ["Analyze qualifications", "Recommend career paths", "Evaluate alternative opportunities", "Identify career progression", "Explain recommendations"]
    input_model, output_model = CandidateInput, CareerOutput
    knowledge_domains, tools = ["careers", "skills"], ["career_recommender", "embeddings"]
    requires_ml_model = False
    required_output_fields = ["recommendations"]

    def execute(self, ctx, inp):
        recs = career_service.recommend(ctx.db, inp.candidate_id)
        ctx.db.commit()
        ctx.cite("db_record", f"candidate_skills:{inp.candidate_id}", "Candidate skills")
        for r in recs[:3]:
            ctx.retrieve(r["career_path"], k=1, domains=["careers"])
        if recs and recs[0]["fit_score"] < 30:
            ctx.warn("Fit scores are low overall; consider adding skills to your profile.")
        return AgentResult(CareerOutput(recommendations=recs), 0.75)


# ---------------- Agent 6 ----------------
class RoadmapInput(BaseModel):
    candidate_id: uuid.UUID
    job_id: uuid.UUID | None = None
    career_path: str | None = None
    weekly_hours: int | None = Field(default=None, ge=2, le=60)


class RoadmapOutput(BaseModel):
    roadmap_id: uuid.UUID
    target_role: str
    total_weeks: int
    weekly_hours: int
    modules: list[dict[str, Any]]


class LearningRoadmapAgent(BaseAgent):
    id, number, name, stage = "agent_06_learning_roadmap", 6, "Learning Roadmap Agent", "departmental"
    description = "Builds weekly learning plans from prioritised gaps with resources, projects and progress tracking."
    responsibilities = ["Generate personalized learning plans", "Create weekly modules", "Recommend learning resources", "Suggest projects", "Track progress", "Adapt learning plans"]
    input_model, output_model = RoadmapInput, RoadmapOutput
    knowledge_domains, tools = ["learning", "skills", "certifications"], ["roadmap_planner", "resource_catalogue"]
    required_output_fields = ["target_role"]

    def execute(self, ctx, inp):
        if not inp.job_id and not inp.career_path:
            raise AgentError("A job_id or career_path is required")
        rm = career_service.create_roadmap(ctx.db, inp.candidate_id, inp.job_id, inp.career_path, inp.weekly_hours)
        ctx.db.commit()
        ctx.cite("db_record", f"learning_roadmaps:{rm.id}", f"Roadmap for {rm.target_role}")
        modules = [{"week": m.week, "title": m.title, "study_hours": m.study_hours, "project": m.project, "objectives": m.objectives,
                    "prerequisites": m.prerequisites, "tasks": [{"id": str(t.id), "title": t.title, "type": t.task_type, "hours": t.estimated_hours,
                                                                  "resource": t.resource.url if t.resource else None} for t in m.tasks]} for m in rm.modules]
        if not modules:
            ctx.warn("No skill gaps found for this target; nothing to learn.")
        return AgentResult(RoadmapOutput(roadmap_id=rm.id, target_role=rm.target_role, total_weeks=rm.total_weeks, weekly_hours=rm.weekly_hours, modules=modules), 0.8)


# ---------------- Agent 7 ----------------
class InterviewInput(BaseModel):
    candidate_id: uuid.UUID
    target_role: str = "Software Developer"
    job_id: uuid.UUID | None = None
    count: int = Field(default=8, ge=3, le=15)


class InterviewOutput(BaseModel):
    session_id: uuid.UUID
    questions: list[dict[str, Any]]
    preparation_tips: list[dict[str, Any]]


class InterviewIntelligenceAgent(BaseAgent):
    id, number, name, stage = "agent_07_interview_intelligence", 7, "Interview Intelligence Agent", "departmental"
    description = "Generates technical, HR, resume-based, coding and scenario questions and evaluates answers with a rubric."
    responsibilities = ["Generate technical and HR questions", "Generate resume-specific questions", "Evaluate candidate answers", "Identify knowledge gaps", "Provide improvement feedback"]
    input_model, output_model = InterviewInput, InterviewOutput
    knowledge_domains, tools = ["interviews"], ["question_bank", "rubric_evaluator", "embeddings"]
    requires_ml_model = True
    required_output_fields = ["questions"]

    def execute(self, ctx, inp):
        s = interview_service.create_session(ctx.db, inp.candidate_id, inp.target_role, inp.job_id, inp.count)
        ctx.db.commit()
        ctx.cite("db_record", f"interview_sessions:{s.id}", "Mock interview session")
        ctx.cite("knowledge", "question_bank", "Curated interview question bank")
        tips = [{"tip": h["content"][:300], "source": h["source"]["title"]} for h in ctx.retrieve(f"interview preparation for {inp.target_role}", k=2, domains=["interviews"])]
        return AgentResult(InterviewOutput(session_id=s.id, questions=[{"id": str(q.id), "category": q.category, "skill": q.skill, "difficulty": q.difficulty,
                                                                         "question": q.question, "source": q.source} for q in s.questions], preparation_tips=tips), 0.8)


# ---------------- Agent 8 ----------------
class TrackingOutput(BaseModel):
    pipeline: dict[str, int]
    total: int
    response_rate: float | None
    follow_ups_due: list[str]
    inactive_30_days: list[str]
    upcoming_interviews: int


class ApplicationTrackingAgent(BaseAgent):
    id, number, name, stage = "agent_08_application_tracking", 8, "Application Tracking Agent", "departmental"
    description = "Tracks application statuses, interviews, reminders and inactivity, and reports pipeline analytics."
    responsibilities = ["Track applications", "Maintain statuses", "Track interviews", "Generate reminders", "Monitor inactive applications", "Generate analytics"]
    input_model, output_model = CandidateInput, TrackingOutput
    tools = ["application_store", "reminder_scheduler"]
    knowledge_domains = ["jobs"]

    def execute(self, ctx, inp):
        from app.models.interview import Interview

        counts = app_service.pipeline_counts(ctx.db, candidate_id=inp.candidate_id)
        rem = app_service.reminders(ctx.db, inp.candidate_id)
        submitted = sum(v for k, v in counts.items() if k not in ("saved",))
        responded = sum(v for k, v in counts.items() if k not in ("saved", "applied", "withdrawn"))
        upcoming = ctx.db.scalar(select(func.count(Interview.id)).join(Application, Application.id == Interview.application_id)
                                 .where(Application.candidate_id == inp.candidate_id, Interview.status == "scheduled")) or 0
        ctx.cite("db_record", f"applications:candidate={inp.candidate_id}", f"{sum(counts.values())} applications")
        return AgentResult(TrackingOutput(pipeline=counts, total=sum(counts.values()), response_rate=round(responded / submitted, 3) if submitted else None,
                                          follow_ups_due=rem["follow_ups_due"], inactive_30_days=rem["inactive_30_days"], upcoming_interviews=upcoming), 0.95)


# ---------------- Agent 9 ----------------
class RecruiterInput(BaseModel):
    job_id: uuid.UUID
    limit: int = Field(default=50, ge=1, le=200)


class RecruiterOutput(BaseModel):
    job_id: uuid.UUID
    job_title: str
    candidates: list[dict[str, Any]]
    notes: list[str]


class RecruiterHRIntelligenceAgent(BaseAgent):
    id, number, name, stage = "agent_09_recruiter_hr_intelligence", 9, "Recruiter and HR Intelligence Agent", "departmental"
    description = "Organises applicants for a job with evidence-backed summaries to support (never replace) recruiter decisions."
    responsibilities = ["Analyze job requirements", "Organize candidate applications", "Identify matching candidates", "Generate evidence-supported candidate summaries", "Support recruiter decisions", "Generate recruitment reports"]
    input_model, output_model = RecruiterInput, RecruiterOutput
    knowledge_domains, tools = ["recruitment", "skills"], ["matching", "summary_builder"]
    required_output_fields = ["job_title"]

    def execute(self, ctx, inp):
        from app.ai.matching import compute_match
        from app.services.skills import related_map

        job = ctx.db.scalar(select(Job).options(selectinload(Job.skills).selectinload(JobSkill.skill)).where(Job.id == inp.job_id))
        if job is None:
            raise AgentError("Job not found")
        if ctx.requester.role != "admin" and job.company_id != ctx.requester.company_id:
            raise AgentError("Job not found")
        ctx.cite("db_record", f"jobs:{job.id}", job.title)
        apps = ctx.db.scalars(select(Application).where(Application.job_id == job.id, Application.status.notin_([ApplicationStatus.SAVED, ApplicationStatus.WITHDRAWN])).limit(inp.limit)).all()
        req = job_service.requirements(job)
        rel = related_map()
        cands = []
        for a in apps:
            rv = ctx.db.get(ResumeVersion, a.resume_version_id) if a.resume_version_id else None
            user = ctx.db.get(User, a.candidate_id)
            skills = candidate_skill_names(ctx.db, a.candidate_id)
            if rv is None or rv.embedding is None:
                cands.append({"application_id": str(a.id), "candidate_name": user.full_name, "status": a.status.value, "summary": ["No analysed resume attached; review manually."], "match": None, "evidence": []})
                continue
            parsed = resume_service.effective_parsed(rv)
            m = compute_match(rv.embedding, job.embedding, skills, req, (parsed.get("experience_months") or 0) / 12 if parsed.get("experience_months") is not None else None, rel)
            sk = m["explanation"]["skills"]
            evidence_map = {s["name"]: s.get("evidence", "") for s in parsed.get("skills", [])}
            summary = []
            if sk.get("matched"):
                summary.append(f"Holds {len(sk['matched'])} of the listed skills: {', '.join(sk['matched'][:8])}.")
            if sk.get("missing"):
                summary.append(f"Not evidenced in resume: {', '.join(sk['missing'][:6])}.")
            if parsed.get("experience_months") is not None:
                summary.append(f"About {parsed['experience_months'] / 12:.1f} years of dated experience found in the resume.")
            if parsed.get("highest_education"):
                summary.append(f"Highest education detected: {parsed['highest_education']}.")
            cands.append({"application_id": str(a.id), "candidate_name": user.full_name, "status": a.status.value, "summary": summary,
                          "match": {k: m[k] for k in ("final_score", "semantic_similarity", "skill_coverage", "experience_relevance")},
                          "evidence": [{"skill": s, "resume_excerpt": evidence_map.get(s, "")[:160]} for s in sk.get("matched", [])[:8]],
                          "resume_version_id": str(rv.id)})
            ctx.cite("db_record", f"resume_versions:{rv.id}", f"Resume of applicant {a.id}")
        cands.sort(key=lambda c: -(c["match"]["final_score"] if c["match"] else -1))
        notes = ["Ordering by compatibility is decision support only. No candidate has been rejected or selected by the AI.",
                 "Protected characteristics are not used in matching."]
        return AgentResult(RecruiterOutput(job_id=job.id, job_title=job.title, candidates=cands, notes=notes), 0.8)


# ---------------- Agent 10 ----------------
class AnalyticsOutput(BaseModel):
    readiness: dict[str, Any]
    resume_score_history: list[dict[str, Any]]
    top_matches: list[dict[str, Any]]
    skill_count: int
    interview_scores: list[dict[str, Any]]
    applications: dict[str, int]


class CareerAnalyticsAgent(BaseAgent):
    id, number, name, stage = "agent_10_career_analytics", 10, "Career Analytics Agent", "departmental"
    description = "Calculates career metrics from stored data: readiness, resume score trend, matches, interview progress."
    responsibilities = ["Calculate career metrics", "Analyze candidate progress", "Monitor skill development", "Analyze job matching trends", "Generate career reports"]
    input_model, output_model = CandidateInput, AnalyticsOutput
    tools = ["analytics_queries"]
    required_output_fields = ["readiness"]

    def execute(self, ctx, inp):
        readiness = career_service.readiness(ctx.db, inp.candidate_id)
        history = ctx.db.execute(select(ResumeVersion.version, ResumeVersion.quality_score, ResumeVersion.created_at).join(Resume)
                                 .where(Resume.candidate_id == inp.candidate_id, ResumeVersion.quality_score.is_not(None)).order_by(ResumeVersion.created_at)).all()
        matches = ctx.db.execute(select(JobMatch.job_id, JobMatch.final_score, Job.title).join(Job).where(JobMatch.candidate_id == inp.candidate_id)
                                 .order_by(JobMatch.final_score.desc()).limit(5)).all()
        sessions = ctx.db.execute(select(InterviewSession.created_at, InterviewSession.overall_score, InterviewSession.target_role)
                                  .where(InterviewSession.user_id == inp.candidate_id, InterviewSession.overall_score.is_not(None)).order_by(InterviewSession.created_at)).all()
        ctx.cite("db_record", f"users:{inp.candidate_id}", "Candidate records (resumes, matches, roadmaps, interviews, applications)")
        ctx.cite("computation", "formula:readiness-v1", "Weighted readiness components")
        return AgentResult(AnalyticsOutput(
            readiness=readiness,
            resume_score_history=[{"version": v, "score": s, "at": t.isoformat()} for v, s, t in history],
            top_matches=[{"job_id": str(j), "score": s, "title": t} for j, s, t in matches],
            skill_count=len(candidate_skill_names(ctx.db, inp.candidate_id)),
            interview_scores=[{"at": t.isoformat(), "score": s, "role": r} for t, s, r in sessions],
            applications=app_service.pipeline_counts(ctx.db, candidate_id=inp.candidate_id),
        ), 0.95)


DEPARTMENTAL_AGENTS = [ResumeIntelligenceAgent, JobDiscoveryAgent, SemanticMatchingAgent, SkillGapAgent, CareerPathAgent,
                       LearningRoadmapAgent, InterviewIntelligenceAgent, ApplicationTrackingAgent, RecruiterHRIntelligenceAgent, CareerAnalyticsAgent]
