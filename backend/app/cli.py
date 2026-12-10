"""Operational commands.

  python -m app.cli seed                 skills, learning resources, agent registry
  python -m app.cli ingest               index knowledge bases into the vector store (RAG)
  python -m app.cli write-instructions   (re)generate agents/<stage>/<agent>.md instruction files
  python -m app.cli train                register dataset, train section classifier, evaluate
  python -m app.cli activate <model_id>  activate a model that passed evaluation
  python -m app.cli benchmark            run all agent benchmark suites
  python -m app.cli status               recompute evidence-based agent statuses
  python -m app.cli create-user --email E --name N --role hr|admin|recruiter [--company C]
  python -m app.cli import-jobs [--search python] [--limit 30]
  python -m app.cli bootstrap            seed + write-instructions + ingest + train + activate + benchmark + status
"""

from __future__ import annotations

import argparse
import getpass
import json
import sys

from sqlalchemy import select

from app.database.session import SessionLocal


def seed(db) -> dict:
    from app.ai import knowledge as kb
    from app.models.learning import LearningResource
    from app.services.skills import get_or_create_skill
    from app.training.status import sync_agents

    n_sk = 0
    for name, *_ in kb.skills():
        if get_or_create_skill(db, name):
            n_sk += 1
    n_res = 0
    for skill, title, url, provider, rtype, level in kb.resources():
        if db.scalar(select(LearningResource.id).where(LearningResource.url == url)):
            continue
        s = get_or_create_skill(db, skill)
        db.add(LearningResource(skill_id=s.id if s else None, title=title, url=url, provider=provider, resource_type=rtype, level=level, is_free=True))
        n_res += 1
    db.commit()
    sync_agents(db)
    return {"skills": n_sk, "new_resources": n_res}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="app.cli")
    sub = p.add_subparsers(dest="cmd", required=True)
    for c in ("seed", "ingest", "write-instructions", "train", "benchmark", "status", "bootstrap"):
        sub.add_parser(c)
    a = sub.add_parser("activate")
    a.add_argument("model_id")
    u = sub.add_parser("create-user")
    u.add_argument("--email", required=True)
    u.add_argument("--name", required=True)
    u.add_argument("--role", required=True, choices=["hr", "admin", "recruiter"])
    u.add_argument("--company")
    u.add_argument("--password", help="omit to be prompted (recommended)")
    sub.add_parser("prod-start")
    j = sub.add_parser("import-jobs")
    j.add_argument("--search")
    j.add_argument("--limit", type=int, default=30)
    args = p.parse_args(argv)

    db = SessionLocal()
    try:
        out: object
        if args.cmd == "seed":
            out = seed(db)
        elif args.cmd == "ingest":
            from app.ai.rag import ingest_all
            from app.training.status import sync_agents

            out = ingest_all(db)
            sync_agents(db)
        elif args.cmd == "write-instructions":
            from app.agents.instructions import write_all

            out = write_all()
        elif args.cmd == "train":
            out = train(db)
        elif args.cmd == "activate":
            import uuid

            from app.training.pipeline import activate_model
            from app.training.status import sync_agents

            m = activate_model(db, uuid.UUID(args.model_id), None)
            sync_agents(db)
            out = {"activated": m.model_name, "version": m.version}
        elif args.cmd == "benchmark":
            from app.training.benchmarks import run_all
            from app.training.status import sync_agents

            out = [{"agent": r.agent_id, "suite": r.suite, "passed": r.passed, "metrics": r.metrics} for r in run_all(db)]
            sync_agents(db)
        elif args.cmd == "status":
            from app.training.status import sync_agents

            out = [{"agent": r.id, "status": r.status.value, "reason": r.status_reason} for r in sync_agents(db)]
        elif args.cmd == "create-user":
            out = create_user(db, args)
        elif args.cmd == "prod-start":
            out = prod_start(db)
        elif args.cmd == "import-jobs":
            from app.services.jobs import import_external

            out = import_external(db, "remotive", args.search, args.limit)
        elif args.cmd == "bootstrap":
            from app.agents.instructions import write_all
            from app.ai.rag import ingest_all
            from app.training.benchmarks import run_all
            from app.training.pipeline import activate_model
            from app.training.status import sync_agents

            out = {"seed": seed(db), "instructions": write_all()}
            out["ingest"] = {k: v for k, v in ingest_all(db).items() if k != "unchanged"}
            t = train(db)
            out["train"] = t
            if t["evaluation_passed"]:
                import uuid

                activate_model(db, uuid.UUID(t["model_id"]), None)
            out["benchmarks"] = [{"agent": r.agent_id, "passed": r.passed} for r in run_all(db)]
            out["status"] = {r.id: r.status.value for r in sync_agents(db)}
        print(json.dumps(out, indent=2, default=str))
        return 0
    finally:
        db.close()


def train(db) -> dict:
    from app.models.training import ModelEvaluation
    from app.training.pipeline import SECTION_AGENT, SECTION_MODEL, create_training_job, register_section_dataset, run_section_training
    from app.training.status import sync_agents

    dv = register_section_dataset(db)
    db.commit()
    job = create_training_job(db, SECTION_AGENT, SECTION_MODEL, dv.id, {"C": 4.0})
    entry = run_section_training(db, job)
    ev = db.scalar(select(ModelEvaluation).where(ModelEvaluation.model_id == entry.id))
    sync_agents(db)
    return {"dataset_version": dv.version, "records": dv.record_count, "splits": dv.split_counts, "model_id": str(entry.id), "model_version": entry.version,
            "test_metrics": {k: ev.metrics[k] for k in ("accuracy", "macro_f1", "n")}, "baseline_test_metrics": {k: ev.baseline_metrics[k] for k in ("accuracy", "macro_f1")},
            "evaluation_passed": ev.passed}


def prod_start(db) -> dict:
    """Idempotent startup for hosts with ephemeral disks (e.g. Hugging Face Spaces).

    Seeds reference data, re-indexes changed knowledge, retrains the section classifier only when no usable active
    model file exists, and creates the admin account from ADMIN_EMAIL/ADMIN_PASSWORD if it does not exist yet.
    """
    import hashlib
    import os
    import uuid
    from pathlib import Path

    from app.agents.instructions import write_all
    from app.ai.rag import ingest_all
    from app.core.config import get_settings
    from app.core.security import hash_password
    from app.models.training import ModelRegistry
    from app.models.user import User, UserRole
    from app.training.benchmarks import run_all
    from app.training.pipeline import activate_model
    from app.training.status import sync_agents

    out: dict = {"seed": seed(db), "instructions": write_all()}
    out["ingested"] = len(ingest_all(db)["ingested"])
    active = db.scalar(select(ModelRegistry).where(ModelRegistry.model_name == "resume_section_classifier", ModelRegistry.deployment_status == "active"))
    path = Path(get_settings().models_dir).parent / active.artifact_path if active else None
    usable = bool(path and path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == active.artifact_sha256)
    if not usable:
        t = train(db)
        if t["evaluation_passed"]:
            activate_model(db, uuid.UUID(t["model_id"]), None)
        out["trained"] = {"version": t["model_version"], "passed": t["evaluation_passed"]}
        out["benchmarks_passed"] = sum(r.passed for r in run_all(db))
    email, pw = os.environ.get("ADMIN_EMAIL"), os.environ.get("ADMIN_PASSWORD")
    if email and pw and db.scalar(select(User).where(User.email == email.lower())) is None:
        db.add(User(email=email.lower(), full_name="Administrator", role=UserRole.ADMIN, hashed_password=hash_password(pw)))
        db.commit()
        out["admin_created"] = email
    sync_agents(db)
    return out


def create_user(db, args) -> dict:
    from app.core.security import hash_password
    from app.models.user import Company, RecruiterProfile, User, UserRole

    from email_validator import EmailNotValidError, validate_email

    try:
        validate_email(args.email, check_deliverability=False)
    except EmailNotValidError as exc:
        print(f"Invalid email: {exc}", file=sys.stderr)
        raise SystemExit(2)
    pw = args.password or getpass.getpass("Password (min 12 chars): ")
    if len(pw) < 12:
        print("Password must be at least 12 characters", file=sys.stderr)
        raise SystemExit(2)
    company = None
    if args.company:
        company = db.scalar(select(Company).where(Company.name == args.company))
        if company is None:
            company = Company(name=args.company, is_verified=True)
            db.add(company)
            db.flush()
    user = User(email=args.email.lower(), full_name=args.name, role=UserRole(args.role), hashed_password=hash_password(pw))
    db.add(user)
    db.flush()
    if args.role in ("hr", "recruiter"):
        db.add(RecruiterProfile(user_id=user.id, company_id=company.id if company else None))
    db.commit()
    return {"id": str(user.id), "email": user.email, "role": args.role, "company": company.name if company else None}


if __name__ == "__main__":
    raise SystemExit(main())
