"""Deploy the platform to a free Hugging Face Docker Space backed by a free Neon PostgreSQL database.

Usage (from the repo root):
  backend/.venv/Scripts/python.exe deploy/deploy_hf_space.py --hf-token-file T --db-url-file D [--space aicip]

Uploads frontend/, backend/, knowledge_bases/ and agents/ plus deploy/space/{Dockerfile,README.md} to the Space,
sets DATABASE_URL, JWT_SECRET_KEY and ADMIN_PASSWORD as Space secrets (never written to the repo), then waits for the
build and checks /api/health. Re-running updates the same Space and keeps existing secrets except DATABASE_URL.
"""

from __future__ import annotations

import argparse
import secrets
import shutil
import sys
import tempfile
import time
from pathlib import Path

import httpx
from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[1]
IGNORE = shutil.ignore_patterns("node_modules", ".venv", "__pycache__", "dist", "storage", "test-results", "playwright-report",
                                ".pytest_cache", "*.pyc", ".env", ".env.*", "e2e")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--hf-token-file", required=True)
    p.add_argument("--db-url-file", required=True)
    p.add_argument("--space", default="ai-career-intelligence")
    p.add_argument("--admin-email", default="admin@aicip.example")
    a = p.parse_args()

    token = Path(a.hf_token_file).read_text(encoding="utf-8").strip()
    db_url = Path(a.db_url_file).read_text(encoding="utf-8").strip()
    if not db_url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
        print("The database URL must start with postgresql://", file=sys.stderr)
        return 2

    api = HfApi(token=token)
    user = api.whoami()["name"]
    repo_id = f"{user}/{a.space}"
    print(f"Hugging Face user: {user}; Space: {repo_id}")
    api.create_repo(repo_id, repo_type="space", space_sdk="docker", private=False, exist_ok=True)

    api.add_space_secret(repo_id, "DATABASE_URL", db_url)
    # Generate secrets once per Space: stored in a local, git-ignored file so re-deploys reuse them.
    local = ROOT / ".dev" / f"space-{a.space}-secrets.txt"
    if local.exists():
        jwt, admin_pw = local.read_text(encoding="utf-8").split("\n")[:2]
    else:
        jwt, admin_pw = secrets.token_urlsafe(48), "Adm-" + secrets.token_urlsafe(12)
        local.parent.mkdir(parents=True, exist_ok=True)
        local.write_text(f"{jwt}\n{admin_pw}\n", encoding="utf-8")
    api.add_space_secret(repo_id, "JWT_SECRET_KEY", jwt)
    api.add_space_secret(repo_id, "ADMIN_PASSWORD", admin_pw)
    api.add_space_variable(repo_id, "ADMIN_EMAIL", a.admin_email)
    host = f"https://{repo_id.replace('/', '-').replace('_', '-').lower()}.hf.space"
    api.add_space_variable(repo_id, "FRONTEND_URL", host)
    api.add_space_variable(repo_id, "CORS_ORIGINS", host)

    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp)
        for d in ("frontend", "backend", "knowledge_bases", "agents"):
            shutil.copytree(ROOT / d, stage / d, ignore=IGNORE)
        shutil.copy(ROOT / "deploy" / "space" / "Dockerfile", stage / "Dockerfile")
        shutil.copy(ROOT / "deploy" / "space" / "README.md", stage / "README.md")
        print("Uploading source…")
        api.upload_folder(repo_id=repo_id, repo_type="space", folder_path=str(stage), commit_message="Deploy AI Career Intelligence Platform",
                          delete_patterns=["*"])

    print(f"Building on Hugging Face (first build ~10–20 min). Logs: https://huggingface.co/spaces/{repo_id}?logs=container")
    deadline = time.time() + 45 * 60
    stage_name = ""
    while time.time() < deadline:
        stage_name = api.get_space_runtime(repo_id).stage
        print(f"  stage: {stage_name}", flush=True)
        if stage_name == "RUNNING":
            break
        if stage_name in ("BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR"):
            print(f"Space failed with {stage_name}; open the logs link above.", file=sys.stderr)
            return 1
        time.sleep(30)
    for _ in range(30):
        try:
            r = httpx.get(f"{host}/api/health", timeout=30)
            if r.status_code == 200:
                print(f"Health: {r.json()}")
                break
        except httpx.HTTPError:
            pass
        time.sleep(10)
    print(f"\nApp URL:  {host}\nAdmin:    {a.admin_email} / {admin_pw}\nSpace:    https://huggingface.co/spaces/{repo_id}")
    return 0 if stage_name == "RUNNING" else 1


if __name__ == "__main__":
    raise SystemExit(main())
