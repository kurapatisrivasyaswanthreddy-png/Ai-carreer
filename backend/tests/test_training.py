"""Phase 12: dataset registry, training, evaluation, activation, rollback, benchmarks, agent status, feedback, RAG."""

from sqlalchemy import select

from app.models import Agent, KnowledgeDocument, UserRole
from app.training.pipeline import grouped_split
from tests.factories import login, make_user, register_candidate


def test_grouped_split_has_no_leakage():
    rows = [{"text": f"t{i}", "label": "x", "group": f"g{i // 5}"} for i in range(500)]
    s = grouped_split(rows)
    groups = {k: {r["group"] for r in v} for k, v in s.items()}
    assert not (groups["train"] & groups["test"]) and not (groups["train"] & groups["validation"])
    assert 0.6 < len(s["train"]) / 500 < 0.8


def test_training_pipeline_activation_and_rollback(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    h = login(client, admin.email)
    dv = client.post("/api/training/datasets", headers=h, json={"n_resumes": 120}).json()
    assert dv["validation_report"]["passed"] and sum(dv["split_counts"].values()) == dv["record_count"]

    job = client.post("/api/training/jobs", headers=h, json={"dataset_version_id": dv["version_id"]}).json()
    assert job["status"] == "completed", job
    models = client.get("/api/training/models", headers=h).json()
    m1 = models[0]
    assert m1["evaluation_passed"] is True and m1["deployment_status"] == "registered"
    ev = client.get("/api/training/evaluations", headers=h).json()["model_evaluations"][0]
    assert ev["metrics"]["macro_f1"] >= ev["baseline_metrics"]["macro_f1"]

    assert client.post(f"/api/training/models/{m1['id']}/activate", headers=h).json()["deployment_status"] == "active"
    client.post("/api/training/jobs", headers=h, json={"dataset_version_id": dv["version_id"], "params": {"C": 1.0}})
    m2 = next(m for m in client.get("/api/training/models", headers=h).json() if m["version"] == 2)
    client.post(f"/api/training/models/{m2['id']}/activate", headers=h)
    rb = client.post(f"/api/training/models/{m2['id']}/rollback", headers=h).json()
    assert rb["version"] == 1 and rb["deployment_status"] == "active"


def test_unknown_model_and_unapproved_dataset_rejected(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    h = login(client, admin.email)
    dv = client.post("/api/training/datasets", headers=h, json={"n_resumes": 60}).json()
    r = client.post("/api/training/jobs", headers=h, json={"dataset_version_id": dv["version_id"], "model_name": "gpt-from-scratch"})
    assert r.status_code == 422


def test_agent_status_is_evidence_based(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    h = login(client, admin.email)
    dash = client.get("/api/training/dashboard", headers=h).json()
    assert dash["total_agents"] == 21
    by_id = {a["id"]: a for a in dash["agents"]}
    # No training job has run in this clean DB, so the ML-backed resume agent cannot be "deployed".
    assert by_id["agent_01_resume_intelligence"]["status"] == "training_pending"
    # No benchmark has run either.
    assert by_id["agent_03_semantic_matching"]["status"] == "evaluation_pending"
    assert all(a["status"] != "deployed" for a in dash["agents"])

    client.post("/api/training/benchmarks/run?agent_id=agent_14_privacy_security", headers=h)
    client.post("/api/training/benchmarks/run?agent_id=agent_12_consistency_validation", headers=h)
    dash = client.get("/api/training/dashboard", headers=h).json()
    by_id = {a["id"]: a for a in dash["agents"]}
    assert by_id["agent_12_consistency_validation"]["status"] == "deployed"
    assert by_id["agent_21_recruitment_communication"]["status"] == "evaluation_pending"


def test_benchmarks_produce_real_metrics(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    h = login(client, admin.email)
    res = {r["agent_id"]: r for r in client.post("/api/training/benchmarks/run", headers=h).json()}
    assert res["agent_14_privacy_security"]["metrics"]["authorization_test_pass_rate"] == 1.0
    assert res["agent_12_consistency_validation"]["metrics"]["calculation_validation"] == 1.0
    assert res["agent_03_semantic_matching"]["case_count"] > 0
    assert 0 <= res["agent_01_resume_intelligence"]["metrics"]["f1"] <= 1
    # Security benchmark must not leave its fixture users behind.
    from app.models import User

    assert db.scalar(select(User).where(User.email.like("bench-%"))) is None


def test_feedback_requires_review_before_training_use(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    ah = login(client, admin.email)
    ch = register_candidate(client)
    fb = client.post("/api/training/feedback", headers=ch, json={"agent_id": "agent_01_resume_intelligence", "category": "incorrect", "comment": "Missed Kubernetes",
                                                                 "corrected_output": {"skills": ["Kubernetes"]}}).json()
    assert fb["review_status"] == "unreviewed"
    assert client.post(f"/api/training/feedback/{fb['id']}/review", headers=ah, json={"review_status": "rejected", "use_for_training": True}).status_code == 422
    ok = client.post(f"/api/training/feedback/{fb['id']}/review", headers=ah, json={"review_status": "accepted", "use_for_training": True}).json()
    assert ok["use_for_training"] is True


def test_rag_retrieval_respects_agent_permissions(db):
    from app.ai.rag import retrieve

    hits = retrieve(db, "agent_17_salary_intelligence", "how are salary estimates calculated", k=3)
    assert hits and all(h["domain"] == "salary" or "agent_17_salary_intelligence" in db.get(KnowledgeDocument, __import__("uuid").UUID(h["source"]["document_id"])).allowed_agents for h in hits)
    assert hits[0]["source"]["title"] == "Salary Intelligence Methodology"
    none = retrieve(db, "agent_17_salary_intelligence", "interview STAR method", k=5, domains=["interviews"])
    assert none == []
    assert db.scalar(select(Agent).where(Agent.id == "agent_01_resume_intelligence")).instruction_sha256
