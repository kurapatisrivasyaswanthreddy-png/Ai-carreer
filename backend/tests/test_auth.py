from datetime import UTC, datetime, timedelta

import jwt
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.models import AuditLog, User, UserRole

VALID = {"email": "Asha@Example.com", "password": "s3curePass", "full_name": "Asha  Rao"}


def register(client, **overrides):
    return client.post("/api/auth/register", json={**VALID, **overrides})


def test_health_reports_database_ok(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "ok"}


def test_register_creates_candidate_and_returns_token(client, db):
    res = register(client)
    assert res.status_code == 201
    body = res.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "asha@example.com"
    assert body["user"]["full_name"] == "Asha Rao"
    assert body["user"]["role"] == "candidate"
    assert "hashed_password" not in body["user"]

    user = db.scalar(select(User).where(User.email == "asha@example.com"))
    assert user is not None
    assert user.hashed_password != VALID["password"]
    assert user.hashed_password.startswith("$argon2")


def test_register_recruiter_role(client):
    res = register(client, role="recruiter")
    assert res.status_code == 201
    assert res.json()["user"]["role"] == "recruiter"


def test_register_rejects_privileged_roles(client):
    for role in ("hr", "admin"):
        res = register(client, email=f"{role}@example.com", role=role)
        assert res.status_code == 422, role


def test_register_duplicate_email_case_insensitive(client):
    assert register(client).status_code == 201
    res = register(client, email="ASHA@example.com")
    assert res.status_code == 409


def test_register_validates_input(client):
    assert register(client, password="short1").status_code == 422
    assert register(client, password="lettersonly").status_code == 422
    assert register(client, email="not-an-email").status_code == 422
    assert register(client, full_name=" ").status_code == 422


def test_login_success_and_me(client, db):
    register(client)
    res = client.post("/api/auth/login", json={"email": "asha@example.com", "password": VALID["password"]})
    assert res.status_code == 200
    token = res.json()["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "asha@example.com"

    actions = db.scalars(select(AuditLog.action).order_by(AuditLog.created_at)).all()
    assert actions == ["auth.register", "auth.login"]


def test_login_failures_share_one_message(client, db):
    register(client)
    wrong_pw = client.post("/api/auth/login", json={"email": "asha@example.com", "password": "wrong1234"})
    no_user = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "wrong1234"})
    assert wrong_pw.status_code == no_user.status_code == 401
    assert wrong_pw.json() == no_user.json()
    failed = db.scalars(select(AuditLog).where(AuditLog.action == "auth.login_failed")).all()
    assert len(failed) == 2


def test_inactive_user_cannot_login(client, db):
    db.add(User(email="off@example.com", hashed_password=hash_password("pass1234"), full_name="Off", role=UserRole.CANDIDATE, is_active=False))
    db.commit()
    res = client.post("/api/auth/login", json={"email": "off@example.com", "password": "pass1234"})
    assert res.status_code == 401


def test_me_requires_valid_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401

    settings = get_settings()
    register(client)
    user_id = client.post("/api/auth/login", json={"email": "asha@example.com", "password": VALID["password"]}).json()["user"]["id"]
    past = datetime.now(UTC) - timedelta(hours=2)
    expired = jwt.encode(
        {"sub": user_id, "role": "candidate", "iat": past, "exp": past + timedelta(minutes=1), "type": "access"},
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    forged = jwt.encode(
        {"sub": user_id, "role": "admin", "iat": datetime.now(UTC), "exp": datetime.now(UTC) + timedelta(minutes=5), "type": "access"},
        "a-different-secret-that-is-long-enough-123",
        algorithm="HS256",
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
