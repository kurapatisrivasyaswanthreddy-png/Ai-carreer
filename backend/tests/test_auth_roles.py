"""Phase 2: sessions, password reset, provisioning, role-based access."""

from email import message_from_bytes
from pathlib import Path

from sqlalchemy import select

from app.core.config import get_settings
from app.models import AuditLog, CandidateConsent, Company, User, UserRole
from tests.factories import login, make_user, register_candidate


def test_register_records_ai_consent(client, db):
    register_candidate(client)
    c = db.scalar(select(CandidateConsent).join(User, User.id == CandidateConsent.user_id).where(User.email == "asha@example.com"))
    assert c.consent_type == "ai_processing" and c.granted is True


def test_logout_revokes_token(client):
    h = register_candidate(client)
    assert client.get("/api/auth/me", headers=h).status_code == 200
    assert client.post("/api/auth/logout", headers=h).status_code == 200
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_logout_all_and_password_change_invalidate_sessions(client):
    h1 = register_candidate(client)
    h2 = login(client, "asha@example.com", "s3curePass1")
    r = client.post("/api/auth/change-password", headers=h1, json={"current_password": "s3curePass1", "new_password": "n3wPassword"})
    assert r.status_code == 200
    assert client.get("/api/auth/me", headers=h2).status_code == 401
    new_h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=new_h).status_code == 200
    assert client.post("/api/auth/logout-all", headers=new_h).status_code == 200
    assert client.get("/api/auth/me", headers=new_h).status_code == 401


def _reset_token_from_outbox() -> str:
    outbox = Path(get_settings().storage_dir) / "outbox"
    latest = max(outbox.glob("*.eml"), key=lambda p: p.stat().st_mtime)
    msg = message_from_bytes(latest.read_bytes())
    body = next(p for p in msg.walk() if p.get_content_type() == "text/plain").get_payload(decode=True).decode()
    return body.split("token=")[1].split()[0]


def test_password_reset_flow_single_use(client):
    register_candidate(client)
    same = client.post("/api/auth/password-reset/request", json={"email": "nobody@example.com"}).json()
    r = client.post("/api/auth/password-reset/request", json={"email": "asha@example.com"})
    assert r.status_code == 200 and r.json() == same  # no account enumeration
    token = _reset_token_from_outbox()
    assert client.post("/api/auth/password-reset/confirm", json={"token": token, "new_password": "R3setPassword"}).status_code == 200
    assert client.post("/api/auth/password-reset/confirm", json={"token": token, "new_password": "Another1pass"}).status_code == 400
    login(client, "asha@example.com", "R3setPassword")


def test_rate_limit_on_login(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    monkeypatch.setattr(settings, "rate_limit_auth_per_minute", 3)
    codes = [client.post("/api/auth/login", json={"email": "x@example.com", "password": "wrong"}).status_code for _ in range(5)]
    assert codes[:3] == [401, 401, 401] and codes[3:] == [429, 429]


def test_admin_provisions_staff_and_role_guards(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    co = Company(name="Acme")
    db.add(co)
    db.commit()
    ah = login(client, admin.email)
    ch = register_candidate(client)

    body = {"email": "hr@acme.com", "full_name": "Hema HR", "role": "hr", "password": "Very-long-pass1", "company_id": str(co.id)}
    assert client.post("/api/admin/users", headers=ch, json=body).status_code == 403
    r = client.post("/api/admin/users", headers=ah, json=body)
    assert r.status_code == 201 and r.json()["role"] == "hr"
    hh = login(client, "hr@acme.com", "Very-long-pass1")

    assert client.get("/api/hr/selections/pending", headers=hh).status_code == 200
    assert client.get("/api/hr/selections/pending", headers=ch).status_code == 403
    assert client.get("/api/admin/security-logs", headers=hh).status_code == 403
    assert client.get("/api/recruiter/applications", headers=ch).status_code == 403
    assert client.get("/api/agents", headers=ch).status_code == 403
    assert client.get("/api/training/dashboard", headers=hh).status_code == 403
    logs = client.get("/api/admin/security-logs", headers=ah).json()
    assert any(l["action"] == "admin.user_created" for l in logs)


def test_deactivated_user_loses_access(client, db):
    admin = make_user(db, "admin@example.com", UserRole.ADMIN)
    h = register_candidate(client)
    uid = client.get("/api/auth/me", headers=h).json()["id"]
    assert client.patch(f"/api/admin/users/{uid}", headers=login(client, admin.email), json={"is_active": False}).status_code == 200
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_account_deletion_removes_personal_data(client, db):
    from tests.factories import upload_resume

    h = register_candidate(client)
    upload_resume(client, h)
    assert client.delete("/api/profile", headers=h).status_code == 400
    assert client.delete("/api/profile?confirm=DELETE", headers=h).status_code == 200
    assert db.scalar(select(User).where(User.email == "asha@example.com")) is None
    assert db.scalar(select(AuditLog).where(AuditLog.action == "account.deleted")) is not None
