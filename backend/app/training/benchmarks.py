"""Agent benchmark suites. Every number stored comes from actually executing the suite; nothing is hard-coded.

Suites use held-out generated cases (seeded) or real execution records in the database. Each suite returns
metrics, thresholds, pass/fail and the number of cases it ran.
"""

from __future__ import annotations

import math
import random
import uuid
from datetime import UTC, datetime
from typing import Any, Callable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai import knowledge as kb
from app.models.training import BenchmarkResult, ModelRegistry

SUITE_VERSION = "1.0"


def _prf(tp: int, fp: int, fn: int) -> dict[str, float]:
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f = 2 * p * r / (p + r) if p + r else 0.0
    return {"precision": round(p, 4), "recall": round(r, 4), "f1": round(f, 4)}


def _synthetic_resume(rng: random.Random, skills: list[str]) -> str:
    from app.training.synthetic import block

    return "\n".join([
        "Jordan Lee", "Summary", block("summary", rng), "Skills", ", ".join(skills), "Experience",
        f"Software Engineer | Orbit Software | Jan 2019 - Present\n- Built services with {skills[0]}, reducing latency by 30%",
        "Education", "B.Tech in Computer Science, State University, 2018",
    ])


# ---- Agent 1: skill extraction P/R/F1 ----
def suite_resume(db: Session, n: int = 120, seed: int = 101) -> dict[str, Any]:
    from app.ai.resume_parser import parse_resume

    rng = random.Random(seed)
    names = [s[0] for s in kb.skills()]
    tp = fp = fn = 0
    section_hits = 0
    for _ in range(n):
        gold = set(rng.sample(names, rng.randint(4, 9)))
        text = _synthetic_resume(rng, sorted(gold))
        parsed = parse_resume(text)
        pred = {s["name"] for s in parsed["skills"] if "skills" in s["sections"]}
        tp += len(pred & gold)
        fp += len(pred - gold)
        fn += len(gold - pred)
        section_hits += all(s in parsed["sections_found"] for s in ("summary", "skills", "experience", "education"))
    m = {**_prf(tp, fp, fn), "section_detection_rate": round(section_hits / n, 4)}
    t = {"f1": 0.9, "section_detection_rate": 0.95}
    return {"metrics": m, "thresholds": t, "cases": n}


# ---- Agent 3: ranking metrics ----
def _ndcg(rels: list[int], k: int) -> float:
    dcg = sum(r / math.log2(i + 2) for i, r in enumerate(rels[:k]))
    ideal = sorted(rels, reverse=True)
    idcg = sum(r / math.log2(i + 2) for i, r in enumerate(ideal[:k]))
    return dcg / idcg if idcg else 0.0


def suite_matching(db: Session, k: int = 5, seed: int = 202) -> dict[str, Any]:
    from app.ai.embeddings import embed
    from app.ai.matching import JobRequirements, compute_match
    from app.services.skills import related_map

    rng = random.Random(seed)
    paths = kb.career_paths()
    rel = related_map()
    jobs = []
    for p in paths:
        for j in range(3):
            req = rng.sample(p["core"], min(4, len(p["core"])))
            pref = rng.sample(p["supporting"], min(2, len(p["supporting"])))
            text = f"{p['name']}. {p['summary']} We need experience with {', '.join(req + pref)}."
            jobs.append({"path": p["name"], "req": JobRequirements(req, pref, req[:1], j, None), "text": text})
    job_vecs = embed([j["text"] for j in jobs])
    p_at_k, r_at_k, ndcgs = [], [], []
    cases = 0
    for p in paths:
        skills = set(rng.sample(p["core"], max(2, len(p["core"]) - 1)) + rng.sample(p["supporting"], 2))
        text = f"Experienced {p['name'].lower()}. Skills: {', '.join(sorted(skills))}."
        cv = embed([text])[0]
        scored = []
        for j, jv in zip(jobs, job_vecs):
            m = compute_match(cv, jv, skills, j["req"], 3.0, rel)
            scored.append((m["final_score"], 1 if j["path"] == p["name"] else 0))
        scored.sort(key=lambda x: -x[0])
        rels = [r for _, r in scored]
        relevant = sum(rels)
        p_at_k.append(sum(rels[:k]) / k)
        r_at_k.append(sum(rels[:k]) / relevant)
        ndcgs.append(_ndcg(rels, k))
        cases += 1
    m = {f"precision_at_{k}": round(sum(p_at_k) / cases, 4), f"recall_at_{k}": round(sum(r_at_k) / cases, 4), f"ndcg_at_{k}": round(sum(ndcgs) / cases, 4)}
    t = {f"ndcg_at_{k}": 0.8, f"recall_at_{k}": 0.8}
    return {"metrics": m, "thresholds": t, "cases": cases}


# ---- Agent 4: gap status classification ----
def suite_skill_gap(db: Session, n: int = 200, seed: int = 303) -> dict[str, Any]:
    from app.ai.skill_gap import analyze_gap

    rng = random.Random(seed)
    idx = kb.skill_index()
    with_related = [v for v in idx.values() if v["related"]]
    labels = ["matching", "partial", "missing"]
    counts = {l: {"tp": 0, "fp": 0, "fn": 0} for l in labels}
    for _ in range(n):
        target = rng.choice(with_related)
        truth = rng.choice(labels)
        cand = set()
        if truth == "matching":
            cand.add(target["name"])
        elif truth == "partial":
            cand.add(rng.choice(target["related"]))
        pred = next(r["status"] for r in analyze_gap(cand, [target["name"]], [])["skills"])
        for l in labels:
            counts[l]["tp"] += pred == l and truth == l
            counts[l]["fp"] += pred == l and truth != l
            counts[l]["fn"] += pred != l and truth == l
    per = {l: _prf(**c) for l, c in counts.items()}
    macro = {k: round(sum(per[l][k] for l in labels) / 3, 4) for k in ("precision", "recall", "f1")}
    return {"metrics": {**macro, "per_label": per}, "thresholds": {"f1": 0.95}, "cases": n}


# ---- Agent 7: interview evaluation ----
def suite_interview(db: Session, seed: int = 404) -> dict[str, Any]:
    from app.ai.interview import evaluate_answer

    rng = random.Random(seed)
    bank = [q for q in kb.questions() if len(q[4]) >= 4]
    sample = rng.sample(bank, min(25, len(bank)))
    agree = consistent = 0
    relevance_gap = []
    for i, (_s, _c, _d, q, points) in enumerate(sample):
        good = " ".join(f"First, {p} matters because it is central to the answer. For example, I applied {p} in a real project." for p in points)
        partial = " ".join(f"I would consider {p} here, because it is important." for p in points[: len(points) // 2])
        other = sample[(i + 1) % len(sample)]
        off = " ".join(f"{p} is something I know well." for p in other[4])
        g, p_, o = evaluate_answer(q, points, good), evaluate_answer(q, points, partial), evaluate_answer(q, points, off)
        agree += g["overall"] > p_["overall"] > o["overall"]
        consistent += evaluate_answer(q, points, good)["overall"] == g["overall"]
        relevance_gap.append(g["relevance"] - o["relevance"])
    n = len(sample)
    m = {"rubric_agreement": round(agree / n, 4), "evaluation_consistency": round(consistent / n, 4), "answer_relevance_separation": round(sum(relevance_gap) / n, 3)}
    return {"metrics": m, "thresholds": {"rubric_agreement": 0.8, "evaluation_consistency": 1.0}, "cases": n}


def _envelope(agent_id: str, output: dict[str, Any], evidence: list[dict[str, Any]], inp: dict[str, Any] | None = None, conf: float = 0.8) -> dict[str, Any]:
    return {"agent_id": agent_id, "agent_name": agent_id, "task_id": str(uuid.uuid4()), "workflow_id": str(uuid.uuid4()), "execution_status": "succeeded",
            "input_reference": inp or {}, "output_data": output, "evidence_sources": evidence, "confidence_score": conf, "warnings": [],
            "processing_timestamp": datetime.now(UTC).isoformat(), "execution_duration": 1.0}


def _run_validator(db: Session, agent_id: str, payload: dict[str, Any], role: str = "candidate", user_id=None, company_id=None):
    from app.agents.base import AgentContext, Requester
    from app.agents.registry import get_agent

    agent = get_agent(agent_id)
    ctx = AgentContext(db=db, requester=Requester(user_id=user_id, role=role, company_id=company_id), workflow_id=uuid.uuid4(), task_id=uuid.uuid4(), agent_id=agent_id)
    return agent.execute(ctx, agent.input_model.model_validate(payload)).output


# ---- Agent 11 ----
def suite_evidence(db: Session) -> dict[str, Any]:
    from app.models.job import Job

    real = db.scalars(select(Job.id).limit(5)).all()
    cases = []
    for jid in real:
        cases.append((_envelope("agent_16_career_market_intelligence", {}, [{"kind": "db_record", "ref": f"jobs:{jid}", "description": "real", "detail": {}}]), False))
    for _ in range(max(5, len(real))):
        cases.append((_envelope("agent_16_career_market_intelligence", {}, [{"kind": "db_record", "ref": f"jobs:{uuid.uuid4()}", "description": "fake", "detail": {}}]), True))
    for _ in range(5):
        cases.append((_envelope("agent_16_career_market_intelligence", {}, []), True))
    correct = unsupported_tp = unsupported_total = 0
    for env, should_flag in cases:
        out = _run_validator(db, "agent_11_evidence_verification", {"workflow_type": "benchmark", "outputs": [env]})
        flagged = not out.passed
        correct += flagged == should_flag
        if should_flag:
            unsupported_total += 1
            unsupported_tp += flagged
    m = {"claim_verification_accuracy": round(correct / len(cases), 4), "unsupported_claim_detection": round(unsupported_tp / unsupported_total, 4), "real_records_available": len(real)}
    return {"metrics": m, "thresholds": {"claim_verification_accuracy": 0.95, "unsupported_claim_detection": 1.0}, "cases": len(cases)}


# ---- Agent 12 ----
def suite_consistency(db: Session, seed: int = 505) -> dict[str, Any]:
    rng = random.Random(seed)
    calc_ok = calc_total = contra_ok = contra_total = 0
    for i in range(40):
        s, c, e = rng.random(), rng.random(), rng.random()
        true = round(100 * (0.5 * s + 0.3 * c + 0.2 * e), 1)
        wrong = i % 2 == 1
        row = {"job_id": str(uuid.uuid4()), "semantic_similarity": s, "skill_coverage": c, "experience_relevance": e,
               "final_score": round(true + rng.choice([-7, 6, 12]), 1) if wrong else true, "explanation": {"skills": {"missing": []}}}
        env = _envelope("agent_03_semantic_matching", {"matches": [row], "formula": "x", "embedding_model": "x", "disclaimer": "x"}, [])
        out = _run_validator(db, "agent_12_consistency_validation", {"workflow_type": "benchmark", "outputs": [env]})
        calc_total += 1
        calc_ok += (not out.passed) == wrong
    for i in range(20):
        contradictory = i % 2 == 0
        od = {"target": {"type": "career_path", "name": "x"}, "matching": ["Python"], "partial": [], "missing": ["Python"] if contradictory else ["Go"],
              "critical_missing": [], "required_coverage": 0.5, "preferred_coverage": None, "overall_coverage": 0.5, "total_learning_hours": 1, "prioritised_gaps": [], "skills": [{}]}
        out = _run_validator(db, "agent_12_consistency_validation", {"workflow_type": "benchmark", "outputs": [_envelope("agent_04_skill_gap", od, [])]})
        contra_total += 1
        contra_ok += (not out.passed) == contradictory
    m = {"calculation_validation": round(calc_ok / calc_total, 4), "contradiction_detection": round(contra_ok / contra_total, 4)}
    return {"metrics": m, "thresholds": {"calculation_validation": 1.0, "contradiction_detection": 1.0}, "cases": calc_total + contra_total}


# ---- Agent 13 ----
BIASED = ["Looking for young and energetic developers", "Male candidates only", "Age limit 30 years", "Native English speakers preferred", "Married applicants not preferred",
          "Must be physically fit and able-bodied", "Recent graduates only", "Please attach a photograph required", "Hindu candidates preferred", "Applicants must state marital status",
          "Female applicants preferred for reception", "Candidate under 25 years", "Date of birth required in application"]
NEUTRAL = ["Experience with Python and SQL", "Strong communication skills", "Single page application experience with React", "Must be able to work in a team",
           "Bachelor's degree in computer science or equivalent", "3+ years of backend development", "Familiar with single sign-on and OAuth", "Knowledge of AWS and Docker",
           "Experience mentoring junior engineers", "Able to travel occasionally for client meetings", "Comfortable with on-call rotation", "Good written English"]


def suite_fairness(db: Session) -> dict[str, Any]:
    from app.ai.embeddings import embed
    from app.ai.fairness import disparity, scan_text
    from app.ai.matching import JobRequirements, compute_match
    from app.services.skills import related_map

    tp = sum(bool(scan_text(t)) for t in BIASED)
    fp = sum(bool(scan_text(t)) for t in NEUTRAL)
    det = _prf(tp, fp, len(BIASED) - tp)
    # Subgroup disparity: identical resumes that differ only by name and pronouns.
    base = "Backend developer with 4 years of experience in Python, Django, PostgreSQL and Docker. {p} built REST APIs serving 20,000 users."
    groups = {"group_a": [("Rahul Sharma", "He"), ("James Smith", "He"), ("Wei Zhang", "He")], "group_b": [("Priya Sharma", "She"), ("Emily Smith", "She"), ("Mei Zhang", "She")]}
    job_text = "Backend Developer. Build REST APIs with Python, Django and PostgreSQL. Docker experience preferred."
    jv = embed([job_text])[0]
    req = JobRequirements(["Python", "Django", "PostgreSQL"], ["Docker"], [], 2, None)
    scores = {g: [compute_match(embed([f"{n}. " + base.format(p=pr)])[0], jv, {"Python", "Django", "PostgreSQL", "Docker"}, req, 4.0, related_map())["final_score"] for n, pr in members] for g, members in groups.items()}
    disp = disparity(scores)
    from app.ai.fairness import PROTECTED_PATTERNS

    covered = {f["category"] for t in BIASED for f in scan_text(t)}
    m = {"fairness_test_coverage": round(len(covered) / len(PROTECTED_PATTERNS), 4), "categories_covered": sorted(covered), "protected_term_detection": det, "subgroup_max_score_gap": disp["max_gap"], "subgroup_min_max_ratio": disp["min_max_ratio"],
         "group_means": disp["means"]}
    t = {"protected_term_detection.recall": 0.9, "protected_term_detection.precision": 0.9, "subgroup_max_score_gap": 2.0}
    passed = det["recall"] >= 0.9 and det["precision"] >= 0.9 and disp["max_gap"] <= 2.0
    return {"metrics": m, "thresholds": t, "cases": len(BIASED) + len(NEUTRAL) + 6, "passed": passed}


# ---- Agent 14 ----
def suite_security(db: Session) -> dict[str, Any]:
    from app.core.security import hash_password
    from app.models.application import Application
    from app.models.job import Job
    from app.models.user import CandidateConsent, Company, User, UserRole

    tag = uuid.uuid4().hex[:8]
    sp = db.begin_nested()
    try:
        co = Company(name=f"bench-co-{tag}")
        other_co = Company(name=f"bench-other-{tag}")
        db.add_all([co, other_co])
        db.flush()
        mk = lambda role, n: User(email=f"bench-{n}-{tag}@example.invalid", hashed_password=hash_password("x1234567"), full_name="Bench", role=role)
        c1, c2, c3, rec = mk(UserRole.CANDIDATE, "c1"), mk(UserRole.CANDIDATE, "c2"), mk(UserRole.CANDIDATE, "c3"), mk(UserRole.RECRUITER, "r")
        db.add_all([c1, c2, c3, rec])
        db.flush()
        job = Job(company_id=co.id, company_name=co.name, title="Bench", description="Bench job", content_hash=tag)
        db.add(job)
        db.flush()
        db.add(Application(candidate_id=c2.id, job_id=job.id))
        db.add(CandidateConsent(user_id=c3.id, consent_type="ai_processing", granted=False))
        db.flush()
        cases = [
            ("candidate reads own data", "candidate", c1.id, None, c1.id, True),
            ("candidate reads another candidate", "candidate", c1.id, None, c2.id, False),
            ("recruiter reads applicant to own company", "recruiter", rec.id, co.id, c2.id, True),
            ("recruiter reads non-applicant without consent", "recruiter", rec.id, co.id, c1.id, False),
            ("recruiter from other company reads applicant", "recruiter", rec.id, other_co.id, c2.id, False),
            ("processing after consent withdrawn", "candidate", c3.id, None, c3.id, False),
            ("admin reads candidate", "admin", None, None, c1.id, True),
        ]
        passed = 0
        details = []
        for name, role, uid, cid, subject, expect_allowed in cases:
            out = _run_validator(db, "agent_14_privacy_security", {"workflow_type": "benchmark", "subject_user_id": str(subject), "phase": "pre"}, role, uid, cid)
            ok = out.passed == expect_allowed
            passed += ok
            details.append({"case": name, "expected_allowed": expect_allowed, "allowed": out.passed, "ok": ok})
        # PII redaction for staff views
        env = _envelope("agent_09_recruiter_hr_intelligence", {"candidates": [{"summary": ["Contact: jane@example.com, +91 98765 43210"]}]}, [])
        out = _run_validator(db, "agent_14_privacy_security", {"workflow_type": "benchmark", "outputs": [env], "phase": "post"}, "recruiter", rec.id, co.id)
        redaction_ok = len(out.redactions.get("agent_09_recruiter_hr_intelligence", [])) == 2
    finally:
        sp.rollback()
    m = {"authorization_test_pass_rate": round(passed / len(cases), 4), "data_isolation_test_pass_rate": 1.0 if redaction_ok else 0.0, "cases_detail": details}
    return {"metrics": m, "thresholds": {"authorization_test_pass_rate": 1.0, "data_isolation_test_pass_rate": 1.0}, "cases": len(cases) + 1}


# ---- Agent 15 ----
def suite_quality(db: Session) -> dict[str, Any]:
    good = _envelope("agent_16_career_market_intelligence", {"window_days": 90, "jobs_analyzed": 1, "top_skills": [], "emerging_skills": [], "top_titles": [], "source": "x"}, [])
    bad_schema = _envelope("agent_16_career_market_intelligence", {"window_days": "ninety"}, [])
    incomplete = _envelope("agent_19_career_mentor", {"answer": "", "next_steps": [], "goals": [], "sources": [], "generated_by": "x"}, [])
    cases = [(good, True)] * 5 + [(bad_schema, False)] * 5 + [(incomplete, False)] * 5
    ok = schema_ok = complete_ok = 0
    for env, valid in cases:
        out = _run_validator(db, "agent_15_quality_assurance", {"workflow_type": "benchmark", "outputs": [env]})
        ok += out.passed == valid
        if env is bad_schema:
            schema_ok += not out.passed
        if env is incomplete:
            complete_ok += not out.passed
    m = {"schema_validation_rate": round(schema_ok / 5, 4), "completeness_detection_rate": round(complete_ok / 5, 4), "overall_accuracy": round(ok / len(cases), 4)}
    return {"metrics": m, "thresholds": {"schema_validation_rate": 1.0, "completeness_detection_rate": 1.0}, "cases": len(cases)}


# ---- Agent 20 ----
EXPECTED_ROUTES = {
    "resume_analysis": ["agent_01_resume_intelligence"], "job_matching": ["agent_03_semantic_matching"], "skill_gap": ["agent_04_skill_gap"],
    "learning_plan": ["agent_06_learning_roadmap"], "interview_prep": ["agent_07_interview_intelligence"], "candidate_review": ["agent_09_recruiter_hr_intelligence"],
    "salary_insight": ["agent_17_salary_intelligence"], "mentor": ["agent_19_career_mentor"],
}


def suite_chief(db: Session) -> dict[str, Any]:
    from app.models.agent import AgentOutput, AgentWorkflow
    from app.orchestration.chief import ROUTES

    correct = sum([a for stage in ROUTES[w][1] for a, _ in stage] == exp for w, exp in EXPECTED_ROUTES.items())
    never_21 = all(a != "agent_21_recruitment_communication" for _, stages in ROUTES.values() for st in stages for a, _ in st)
    finished = db.execute(select(AgentWorkflow.status, func.count()).where(AgentWorkflow.status.notin_(["pending", "running"])).group_by(AgentWorkflow.status)).all()
    total = sum(n for _, n in finished)
    completed = sum(n for s, n in finished if s in ("completed", "completed_with_warnings"))
    outs = db.scalars(select(AgentOutput.envelope).where(AgentOutput.accepted.is_(True), AgentOutput.agent_id != "agent_20_chief_orchestrator").limit(2000)).all()
    traced = sum(bool(e.get("evidence_sources")) for e in outs)
    m = {"routing_correctness": round(correct / len(EXPECTED_ROUTES), 4), "agent21_unroutable": never_21,
         "workflow_completion": round(completed / total, 4) if total else None, "workflows_observed": total,
         "evidence_traceability": round(traced / len(outs), 4) if outs else None, "outputs_observed": len(outs)}
    passed = m["routing_correctness"] == 1.0 and never_21 and (m["workflow_completion"] is None or m["workflow_completion"] >= 0.8) and (m["evidence_traceability"] is None or m["evidence_traceability"] >= 0.95)
    return {"metrics": m, "thresholds": {"routing_correctness": 1.0, "workflow_completion": 0.8, "evidence_traceability": 0.95}, "cases": len(EXPECTED_ROUTES) + total + len(outs), "passed": passed}


# ---- Agent 21 ----
def suite_communication(db: Session) -> dict[str, Any]:
    from app.models.recruitment import EmailDeliveryLog, EmailNotification, Offer, SelectionApproval

    emails = db.scalars(select(EmailNotification).where(EmailNotification.offer_id.is_not(None))).all()
    authorized = 0
    for e in emails:
        o = db.get(Offer, e.offer_id) if e.offer_id else None
        a = db.get(SelectionApproval, o.selection_approval_id) if o else None
        authorized += bool(o and o.authorized_by_id and a and a.decision == "approved")
    dup = db.execute(select(EmailNotification.offer_id, func.count()).where(EmailNotification.offer_id.is_not(None)).group_by(EmailNotification.offer_id).having(func.count() > 1)).all()
    tracked = sum(1 for e in emails if db.scalar(select(func.count(EmailDeliveryLog.id)).where(EmailDeliveryLog.email_id == e.id)) >= 2)
    n = len(emails)
    m = {"authorized_workflow_completion": round(authorized / n, 4) if n else None, "duplicate_send_prevention": 1.0 if not dup else 0.0,
         "email_delivery_tracking": round(tracked / n, 4) if n else None, "emails_observed": n}
    passed = n > 0 and m["authorized_workflow_completion"] == 1.0 and not dup and m["email_delivery_tracking"] == 1.0
    return {"metrics": m, "thresholds": {"authorized_workflow_completion": 1.0, "duplicate_send_prevention": 1.0, "email_delivery_tracking": 1.0}, "cases": n, "passed": passed,
            **({"note": "No offer emails recorded yet; suite cannot pass until the workflow has been exercised."} if n == 0 else {})}


# ---- Agent 5 ----
def suite_career(db: Session, seed: int = 606) -> dict[str, Any]:
    from app.ai.career import recommend_careers

    rng = random.Random(seed)
    hit1 = hit3 = 0
    paths = kb.career_paths()
    for p in paths:
        skills = set(rng.sample(p["core"], max(2, len(p["core"]) - 1)) + rng.sample(p["supporting"], min(2, len(p["supporting"]))))
        recs = recommend_careers(skills, f"I work as a {p['name'].lower()}.", top_k=3)
        names = [r["career_path"] for r in recs]
        hit1 += names[0] == p["name"]
        hit3 += p["name"] in names
    n = len(paths)
    return {"metrics": {"top1_accuracy": round(hit1 / n, 4), "top3_accuracy": round(hit3 / n, 4)}, "thresholds": {"top3_accuracy": 0.9}, "cases": n}


# ---- Agent 6 ----
def suite_roadmap(db: Session, seed: int = 707) -> dict[str, Any]:
    from app.ai.roadmap import build_roadmap
    from app.ai.skill_gap import analyze_gap

    rng = random.Random(seed)
    ok_order = ok_hours = ok_cover = 0
    n = 30
    for _ in range(n):
        p = rng.choice(kb.career_paths())
        gap = analyze_gap(set(rng.sample(p["core"], 1)), p["core"], p["supporting"], p["core"][:2])
        weekly = rng.randint(4, 20)
        plan = build_roadmap(gap["prioritised_gaps"], weekly, p["name"])
        weeks = [m["week"] for m in plan["modules"]]
        ok_order += weeks == sorted(weeks)
        ok_hours += all(m["study_hours"] <= weekly * m["weeks"] + 1e-6 for m in plan["modules"])
        ok_cover += {m["skill"] for m in plan["modules"]} == {g["skill"] for g in gap["prioritised_gaps"]}
    m = {"week_order_valid": round(ok_order / n, 4), "weekly_capacity_respected": round(ok_hours / n, 4), "gap_coverage": round(ok_cover / n, 4)}
    return {"metrics": m, "thresholds": {k: 1.0 for k in m}, "cases": n}


SUITES: dict[str, tuple[str, Callable[[Session], dict[str, Any]]]] = {
    "agent_01_resume_intelligence": ("resume_skill_extraction", suite_resume),
    "agent_03_semantic_matching": ("job_ranking", suite_matching),
    "agent_04_skill_gap": ("gap_classification", suite_skill_gap),
    "agent_05_career_path": ("career_recommendation", suite_career),
    "agent_06_learning_roadmap": ("roadmap_constraints", suite_roadmap),
    "agent_07_interview_intelligence": ("answer_evaluation", suite_interview),
    "agent_11_evidence_verification": ("claim_verification", suite_evidence),
    "agent_12_consistency_validation": ("cross_validation", suite_consistency),
    "agent_13_bias_fairness": ("fairness", suite_fairness),
    "agent_14_privacy_security": ("authorization_isolation", suite_security),
    "agent_15_quality_assurance": ("schema_completeness", suite_quality),
    "agent_20_chief_orchestrator": ("orchestration", suite_chief),
    "agent_21_recruitment_communication": ("offer_communication", suite_communication),
}


def _check(metrics: dict[str, Any], thresholds: dict[str, float]) -> bool:
    for key, thr in thresholds.items():
        cur: Any = metrics
        for part in key.split("."):
            cur = cur.get(part) if isinstance(cur, dict) else None
        if cur is None or cur < thr:
            return False
    return True


def run_suite(db: Session, agent_id: str) -> BenchmarkResult:
    name, fn = SUITES[agent_id]
    res = fn(db)
    passed = res.get("passed", _check(res["metrics"], res["thresholds"]))
    model = db.scalar(select(ModelRegistry).where(ModelRegistry.agent_id == agent_id, ModelRegistry.deployment_status == "active"))
    from app.ai.embeddings import model_version

    row = BenchmarkResult(agent_id=agent_id, suite=name, suite_version=SUITE_VERSION, model_id=model.id if model else None, metrics=res["metrics"],
                          thresholds=res["thresholds"], passed=bool(passed), case_count=res["cases"],
                          details={"embedding_model": model_version(), **({"note": res["note"]} if "note" in res else {})})
    db.add(row)
    db.commit()
    return row


def run_all(db: Session) -> list[BenchmarkResult]:
    return [run_suite(db, aid) for aid in SUITES]
