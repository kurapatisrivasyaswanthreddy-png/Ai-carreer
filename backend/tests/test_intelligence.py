"""Phases 3–6 + 8–11: resume intelligence, jobs, matching, gaps, careers, roadmaps, interviews via the agent system."""

from sqlalchemy import func, select

from app.models import AgentExecution, AgentOutput, AgentValidation, AgentWorkflow, ExtractedSkill, Job
from tests.factories import company_setup, docx_bytes, job_payload, register_candidate, upload_resume


def test_pdf_resume_upload_and_analysis(client, db):
    h = register_candidate(client)
    out = upload_resume(client, h)
    a = out["analysis"]
    parsed, result = None, a["result"]
    parsed = result["parsed"]
    skills = {s["name"] for s in parsed["skills"]}
    assert {"Python", "Django", "FastAPI", "PostgreSQL", "Docker", "Git", "REST APIs", "Pandas", "Linux", "SQL"} <= skills
    assert parsed["email"] == "asha.rao@example.com"
    assert parsed["phone"]
    assert parsed["highest_education"] == "bachelor"
    assert 40 <= parsed["experience_months"] <= 120
    assert {"summary", "skills", "experience", "education", "projects", "certifications"} <= set(parsed["sections_found"])
    assert 0 < result["score"] <= 100 and "not an official score" in result["disclaimer"]
    assert sum(c["earned"] for c in result["components"]) == result["score"]
    assert a["workflow"]["status"] in ("completed", "completed_with_warnings")
    assert a["evidence"] and a["confidence"] > 0.5
    assert db.scalar(select(func.count(ExtractedSkill.id))) >= 10
    # Every agent call is recorded: the resume agent plus the 5 validators and the chief.
    wf_id = a["workflow"]["id"]
    agents = {e for (e,) in db.execute(select(AgentExecution.agent_id).join(AgentOutput, AgentOutput.execution_id == AgentExecution.id).where(AgentOutput.workflow_id == wf_id))}
    assert {"agent_01_resume_intelligence", "agent_11_evidence_verification", "agent_12_consistency_validation", "agent_13_bias_fairness",
            "agent_14_privacy_security", "agent_15_quality_assurance", "agent_20_chief_orchestrator"} <= agents
    assert db.scalar(select(func.count(AgentValidation.id)).where(AgentValidation.workflow_id == wf_id)) >= 5


def test_docx_resume_and_version_comparison(client):
    h = register_candidate(client)
    first = upload_resume(client, h)
    rid = first["resume_id"]
    improved = docx_bytes().replace(b"", b"")
    r = client.post("/api/resumes/upload", headers=h, data={"resume_id": rid}, files={"file": ("resume.docx", improved, "application/octet-stream")})
    assert r.status_code == 201, r.text
    assert r.json()["version"]["version"] == 2
    cmp = client.get(f"/api/resumes/{rid}/compare?from_version=1&to_version=2", headers=h)
    assert cmp.status_code == 200 and "score_change" in cmp.json()


def test_rejects_non_document_upload(client):
    h = register_candidate(client)
    r = client.post("/api/resumes/upload", headers=h, files={"file": ("evil.pdf", b"MZ\x90\x00 not a pdf", "application/pdf")})
    assert r.status_code == 415


def test_candidate_corrections_apply(client):
    h = register_candidate(client)
    rid = upload_resume(client, h)["resume_id"]
    r = client.patch(f"/api/resumes/{rid}/corrections", headers=h, json={"skills": ["Python", "Kubernetes"], "experience_months": 60})
    assert r.status_code == 200
    names = {s["name"] for s in r.json()["parsed"]["skills"]}
    assert names == {"Python", "Kubernetes"} and r.json()["parsed"]["experience_months"] == 60
    assert client.patch(f"/api/resumes/{rid}/corrections", headers=h, json={"raw_text": "x"}).status_code == 422


def test_job_posting_matching_and_explanation(client, db):
    _co, rh, _hh, _rec, _hr = company_setup(db, client)
    r = client.post("/api/recruiter/jobs", headers=rh, json=job_payload())
    assert r.status_code == 201, r.text
    job = r.json()
    assert set(job["required_skills"]) == {"Python", "FastAPI", "PostgreSQL", "Docker"} and job["verification_status"] == "verified"
    client.post("/api/recruiter/jobs", headers=rh, json=job_payload(title="iOS Developer", description="Build native iOS apps in Swift and SwiftUI for our banking customers. Experience with Xcode required.",
                                                                     required_skills=["Swift", "iOS"], preferred_skills=[], critical_skills=[]))
    dup = client.post("/api/recruiter/jobs", headers=rh, json=job_payload())
    assert dup.json()["duplicate_of"] == job["id"]

    h = register_candidate(client)
    upload_resume(client, h)
    m = client.post("/api/jobs/match", headers=h, json={})
    assert m.status_code == 200, m.text
    matches = m.json()["result"]["matches"]
    assert matches[0]["title"] == "Backend Python Developer"
    top = matches[0]
    assert abs(top["final_score"] - round(100 * (0.5 * top["semantic_similarity"] + 0.3 * top["skill_coverage"] + 0.2 * top["experience_relevance"]), 1)) <= 0.1
    assert "not the probability of being hired" in top["explanation"]["disclaimer"]
    assert matches[-1]["final_score"] < top["final_score"]


def test_biased_job_is_flagged(client, db):
    _co, rh, *_ = company_setup(db, client)
    r = client.post("/api/recruiter/jobs", headers=rh, json=job_payload(description="We want young male candidates only to build Python REST APIs with FastAPI and PostgreSQL in our team."))
    assert r.json()["verification_status"] == "flagged"
    assert {f["category"] for f in r.json()["fairness_findings"]} >= {"age", "gender"}


def test_skill_gap_career_roadmap_interview(client, db):
    h = register_candidate(client)
    upload_resume(client, h)
    gap = client.post("/api/skills/analyze", headers=h, json={"career_path": "Data Analyst"}).json()["result"]
    assert "SQL" in gap["matching"] and "Power BI" in gap["missing"]
    assert not (set(gap["matching"]) & set(gap["missing"]))

    recs = client.post("/api/career/recommendations", headers=h).json()["result"]["recommendations"]
    assert recs[0]["career_path"] in ("Python Developer", "Backend Developer") and recs[0]["reasons"]
    assert [r["fit_score"] for r in recs] == sorted([r["fit_score"] for r in recs], reverse=True)

    rm = client.post("/api/roadmap/generate", headers=h, json={"career_path": "Data Analyst", "weekly_hours": 6}).json()
    modules = rm["roadmap"]["modules"]
    assert {m["title"].split(" (")[0] for m in modules} >= {"Power BI"}
    task = modules[0]["tasks"][0]
    upd = client.patch(f"/api/roadmap/tasks/{task['id']}", headers=h, json={"is_completed": True})
    assert upd.json()["progress"]["tasks_completed"] == 1

    iv = client.post("/api/interview/generate", headers=h, json={"target_role": "Python Developer", "count": 6}).json()["session"]
    cats = {q["category"] for q in iv["questions"]}
    assert "technical" in cats and ("resume" in cats or "hr" in cats)
    q = next(q for q in iv["questions"] if q["skill"] == "Python") if any(q["skill"] == "Python" for q in iv["questions"]) else iv["questions"][0]
    good = client.post("/api/interview/evaluate", headers=h, json={"question_id": q["id"], "answer": "A list is mutable while a tuple is immutable, so tuples can be used as dictionary keys. Tuples use less memory, which matters for performance. For example, I use tuples for fixed records and lists when I need to append."}).json()
    assert 0 <= good["overall"] <= 10 and good["covered_points"] is not None

    readiness = client.get("/api/career/readiness", headers=h).json()
    assert abs(sum(c["contribution"] for c in readiness["components"]) - readiness["score"]) < 0.6
    assert "not an objective measure" in readiness["disclaimer"]


def test_full_career_report_runs_multiple_agents_in_stages(client, db):
    _co, rh, *_ = company_setup(db, client)
    client.post("/api/recruiter/jobs", headers=rh, json=job_payload())
    h = register_candidate(client)
    upload_resume(client, h)
    r = client.post("/api/career/report", headers=h)
    assert r.status_code == 200
    rep = r.json()
    assert rep["status"] in ("completed", "completed_with_warnings")
    assert set(rep["routed_agents"]) == {"agent_03_semantic_matching", "agent_05_career_path", "agent_08_application_tracking", "agent_04_skill_gap",
                                         "agent_18_certification_intelligence", "agent_10_career_analytics", "agent_19_career_mentor"}
    assert "agent_21_recruitment_communication" not in rep["routed_agents"]
    gap = rep["report"]["sections"]["agent_04_skill_gap"]["output_data"]
    assert gap["target"]["type"] == "job"  # derived from the top match of stage 1
    assert rep["report"]["sections"]["agent_19_career_mentor"]["output_data"]["sources"]


def test_privacy_agent_blocks_after_consent_withdrawn(client):
    h = register_candidate(client)
    upload_resume(client, h)
    client.put("/api/profile/consents", headers=h, json={"consent_type": "ai_processing", "granted": False})
    r = client.post("/api/career/recommendations", headers=h)
    assert r.status_code == 403
    assert any(f["code"] == "consent_revoked" for f in r.json()["detail"]["findings"])


def test_market_and_salary_use_only_platform_data(client, db):
    _co, rh, *_ = company_setup(db, client)
    for i in range(3):
        client.post("/api/recruiter/jobs", headers=rh, json=job_payload(title=f"Data Analyst {i}", description=f"Analyse sales data with SQL, Excel and Power BI dashboards for region {i}. Present insights to stakeholders.",
                                                                         required_skills=["SQL", "Excel", "Power BI"], preferred_skills=[], critical_skills=[], salary_min=600000 + i * 100000, salary_max=900000 + i * 100000))
    h = register_candidate(client)
    sal = client.get("/api/career/salary?role=data analyst", headers=h).json()["result"]
    inr = next(r for r in sal["results"] if r["currency"] == "INR")
    assert inr["sample_size"] == 3 and inr["median"] == 850000 and inr["confidence"] == "low"
    none = client.get("/api/career/salary?role=astronaut", headers=h).json()["result"]
    assert none["results"] == []
    mk = client.get("/api/career/market", headers=h).json()["result"]
    assert mk["jobs_analyzed"] == db.scalar(select(func.count(Job.id)))
    assert mk["top_skills"][0]["skill"] in ("SQL", "Excel", "Power BI")


def test_workflow_idempotency_and_unknown_type(client, db):
    h = register_candidate(client)
    upload_resume(client, h)
    body = {"workflow_type": "career_analytics", "params": {}, "idempotency_key": "abc-123"}
    a = client.post("/api/agents/workflows/run", headers=h, json=body).json()
    b = client.post("/api/agents/workflows/run", headers=h, json=body).json()
    assert a["id"] == b["id"]
    assert db.scalar(select(func.count(AgentWorkflow.id)).where(AgentWorkflow.idempotency_key == "abc-123")) == 1
    assert client.post("/api/agents/workflows/run", headers=h, json={"workflow_type": "hire_everyone"}).status_code == 422
    assert client.post("/api/agents/workflows/run", headers=h, json={"workflow_type": "candidate_review", "params": {"job_id": "x"}}).status_code == 422


def test_candidate_cannot_target_another_candidate(client, db):
    h1 = register_candidate(client)
    upload_resume(client, h1)
    other = client.get("/api/auth/me", headers=h1).json()["id"]
    h2 = register_candidate(client, "bob@example.com", "Bob Stone")
    r = client.post("/api/agents/workflows/run", headers=h2, json={"workflow_type": "career_analytics", "params": {"candidate_id": other}}).json()
    # Candidate workflows are always rebound to the requester; Bob gets Bob's (empty) analytics, never Asha's.
    section = r["report"]["sections"]["agent_10_career_analytics"]["output_data"]
    assert section["skill_count"] == 0


def test_discovery_with_no_open_jobs_returns_empty_list(client):
    h = register_candidate(client)
    r = client.post("/api/jobs/discover", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["result"]["jobs"] == [] and r.json()["warnings"]
