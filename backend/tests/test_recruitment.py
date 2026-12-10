"""Phases 13–14: applications, recruiter pipeline, HR approvals, offer lifecycle with real SMTP delivery."""

from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.models import ApplicationStatusHistory, EmailDeliveryLog, EmailNotification, Offer
from tests.factories import company_setup, job_payload, register_candidate, upload_resume

TEMPLATE = {
    "name": "Standard offer",
    "body": "Dear {candidate_name},\n\nWe are pleased to offer you the position of {designation} at {company_name} with a salary of {salary}. "
            "Your joining date is {joining_date} at {reporting_location}. Please respond by {response_deadline}.\n\n{hr_contact_name} ({hr_contact_email})",
    "employment_conditions": "Probation period of six months. Notice period of thirty days. Standard company policies apply.",
}


@pytest.fixture
def smtp_server(monkeypatch):
    """A real local SMTP server (aiosmtpd) so the SMTP code path is exercised end to end."""
    from aiosmtpd.controller import Controller

    class Sink:
        def __init__(self):
            self.messages = []

        async def handle_DATA(self, server, session, envelope):
            self.messages.append(envelope)
            return "250 OK"

    sink = Sink()
    import socket

    with socket.socket() as sock:  # pick a free port (aiosmtpd cannot self-test port 0)
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    ctl = Controller(sink, hostname="127.0.0.1", port=port)
    ctl.start()
    s = get_settings()
    for k, v in {"email_backend": "smtp", "smtp_host": "127.0.0.1", "smtp_port": port, "smtp_use_tls": False, "smtp_use_ssl": False,
                 "smtp_username": None, "smtp_password": None}.items():
        monkeypatch.setattr(s, k, v)
    yield sink
    ctl.stop()


def _pipeline_to_interview(client, db):
    co, rh, hh, rec, hr = company_setup(db, client)
    job = client.post("/api/recruiter/jobs", headers=rh, json=job_payload()).json()
    ch = register_candidate(client)
    upload_resume(client, ch)
    app = client.post("/api/applications", headers=ch, json={"job_id": job["id"]}).json()
    assert app["status"] == "applied"
    assert client.post("/api/applications", headers=ch, json={"job_id": job["id"]}).status_code == 409

    review = client.get(f"/api/recruiter/jobs/{job['id']}/candidates", headers=rh).json()["result"]
    cand = review["candidates"][0]
    assert cand["match"]["final_score"] > 0 and cand["evidence"] and "No candidate has been rejected" in review["notes"][0]
    assert "asha.rao@example.com" not in str(review)  # PII redacted / excluded for staff view

    assert client.patch(f"/api/applications/{app['id']}", headers=rh, json={"status": "shortlisted"}).json()["status"] == "shortlisted"
    iv = client.post("/api/recruiter/interviews", headers=rh, json={"application_id": app["id"], "round_name": "Technical round",
                                                                      "starts_at": (datetime.now(UTC) + timedelta(days=3)).isoformat()})
    assert iv.status_code == 201, iv.text
    client.patch(f"/api/recruiter/interviews/{iv.json()['id']}", headers=rh, json={"status": "completed", "rating": 4.5, "recommendation": "strong_yes"})
    return co, rh, hh, ch, job, app


def _offer_terms(app_id, template_id):
    return {"application_id": app_id, "template_id": template_id, "designation": "Backend Engineer", "salary_amount": 1650000, "salary_currency": "INR",
            "joining_date": (date.today() + timedelta(days=45)).isoformat(), "reporting_location": "Orbit Software, MG Road, Bengaluru",
            "response_deadline": (date.today() + timedelta(days=10)).isoformat(), "hr_contact_name": "Hema HR", "hr_contact_email": "hr@orbit.com"}


def test_full_recruitment_lifecycle_with_smtp(client, db, smtp_server):
    _co, rh, hh, ch, job, app = _pipeline_to_interview(client, db)

    # Recruiters cannot approve selections or set offer statuses; AI has no path to do so.
    assert client.post(f"/api/hr/selections/{app['id']}/approve", headers=rh, json={"justification": "Great interview results"}).status_code == 403
    assert client.patch(f"/api/applications/{app['id']}", headers=rh, json={"status": "offered"}).status_code == 422

    t = client.post("/api/hr/templates", headers=hh, json=TEMPLATE).json()
    # Offer generation is blocked before HR selection approval.
    blocked = client.post("/api/offers/generate", headers=hh, json=_offer_terms(app["id"], t["id"]))
    assert blocked.status_code in (409, 422)
    assert client.post(f"/api/hr/templates/{t['id']}/approve", headers=hh).status_code == 200

    pending = client.get("/api/hr/selections/pending", headers=hh).json()
    assert pending[0]["application_id"] == app["id"]
    assert client.post(f"/api/hr/selections/{app['id']}/approve", headers=hh, json={"justification": "Strong technical interview, rating 4.5"}).status_code == 200
    assert client.post(f"/api/hr/selections/{app['id']}/approve", headers=hh, json={"justification": "Second attempt should fail"}).status_code == 409

    missing = {**_offer_terms(app["id"], t["id"])}
    missing.pop("reporting_location")
    assert client.post("/api/offers/generate", headers=hh, json=missing).status_code == 422

    offer = client.post("/api/offers/generate", headers=hh, json=_offer_terms(app["id"], t["id"]))
    assert offer.status_code == 201, offer.text
    offer = offer.json()
    assert offer["status"] == "draft" and "Asha Rao" in offer["letter_text"] and "INR 1,650,000.00" in offer["letter_text"]
    assert client.post("/api/offers/generate", headers=hh, json=_offer_terms(app["id"], t["id"])).status_code == 409  # duplicate offer

    # Candidate cannot see a draft; sending a draft is refused.
    assert client.get(f"/api/offers/{offer['id']}", headers=ch).status_code == 404
    assert client.post(f"/api/offers/{offer['id']}/send", headers=hh).status_code == 409

    assert client.post(f"/api/offers/{offer['id']}/approve", headers=hh).json()["status"] == "authorized"
    sent = client.post(f"/api/offers/{offer['id']}/send", headers=hh)
    assert sent.status_code == 200, sent.text
    assert sent.json()["email_status"] == "sent" and sent.json()["offer_status"] == "sent"
    assert len(smtp_server.messages) == 1
    raw = smtp_server.messages[0].content.decode(errors="replace")
    assert "Congratulations! You Have Been Selected" in raw or "Congratulations!" in raw
    assert "application/pdf" in raw

    # Duplicate send prevention
    again = client.post(f"/api/offers/{offer['id']}/send", headers=hh)
    assert again.status_code == 409 and len(smtp_server.messages) == 1
    assert db.scalar(select(func.count(EmailNotification.id))) == 1
    assert db.scalar(select(func.count(EmailDeliveryLog.id))) == 2  # attempt + sent

    # Candidate views the full offer and PDF, then accepts.
    view = client.get(f"/api/offers/{offer['id']}", headers=ch).json()
    assert view["employment_conditions"].startswith("Probation") and view["status"] == "sent"
    pdf = client.get(f"/api/offers/{offer['id']}/pdf", headers=ch)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert client.post(f"/api/offers/{offer['id']}/respond", headers=ch, json={"decision": "accepted", "confirm_reviewed_terms": False}).status_code == 422
    acc = client.post(f"/api/offers/{offer['id']}/respond", headers=ch, json={"decision": "accepted", "confirm_reviewed_terms": True})
    assert acc.status_code == 200 and acc.json()["joining"]["reporting_location"].startswith("Orbit")
    assert client.post(f"/api/offers/{offer['id']}/respond", headers=ch, json={"decision": "declined", "confirm_reviewed_terms": True}).status_code == 409

    history = [h.to_status for h in db.scalars(select(ApplicationStatusHistory).order_by(ApplicationStatusHistory.created_at))]
    assert history == ["applied", "shortlisted", "interview", "offered", "offer_accepted"]
    notes = client.get("/api/notifications", headers=hh).json()["items"]
    assert any(n["kind"] == "offer.accepted" for n in notes)

    emails = client.get("/api/notifications/email-history", headers=hh).json()
    assert emails[0]["status"] == "sent" and [l["event"] for l in emails[0]["log"]] == ["attempt", "sent"]

    # Agent 21 benchmark now has real records to evaluate.
    from app.training.benchmarks import run_suite

    b = run_suite(db, "agent_21_recruitment_communication")
    assert b.passed and b.metrics["duplicate_send_prevention"] == 1.0


def test_offer_decline_and_send_failure_is_tracked(client, db, monkeypatch):
    _co, _rh, hh, ch, _job, app = _pipeline_to_interview(client, db)
    t = client.post("/api/hr/templates", headers=hh, json=TEMPLATE).json()
    client.post(f"/api/hr/templates/{t['id']}/approve", headers=hh)
    client.post(f"/api/hr/selections/{app['id']}/approve", headers=hh, json={"justification": "Good interview performance"})
    offer = client.post("/api/offers/generate", headers=hh, json=_offer_terms(app["id"], t["id"])).json()
    client.post(f"/api/offers/{offer['id']}/approve", headers=hh)

    s = get_settings()
    monkeypatch.setattr(s, "email_backend", "smtp")
    monkeypatch.setattr(s, "smtp_host", "127.0.0.1")
    monkeypatch.setattr(s, "smtp_port", 1)  # nothing listens here
    failed = client.post(f"/api/offers/{offer['id']}/send", headers=hh).json()
    assert failed["email_status"] == "failed" and failed["offer_status"] == "send_failed"
    assert client.get(f"/api/offers/{offer['id']}", headers=ch).status_code == 404  # not visible until delivered

    monkeypatch.setattr(s, "email_backend", "log")
    ok = client.post(f"/api/offers/{offer['id']}/send", headers=hh).json()
    assert ok["email_status"] == "logged" and any("not delivered" in w for w in ok["warnings"])
    assert db.scalar(select(func.count(EmailNotification.id))) == 1  # retry reused the same idempotent record

    dec = client.post(f"/api/offers/{offer['id']}/respond", headers=ch, json={"decision": "declined", "reason": "Accepted another offer", "confirm_reviewed_terms": True})
    assert dec.json()["status"] == "declined"
    assert db.scalar(select(Offer.status)).value == "declined"


def test_other_company_hr_cannot_touch_offer(client, db):
    _co, _rh, hh, _ch, _job, app = _pipeline_to_interview(client, db)
    _co2, _rh2, hh2, *_ = company_setup(db, client, name="Rival Corp")
    assert client.post(f"/api/hr/selections/{app['id']}/approve", headers=hh2, json={"justification": "Trying to poach"}).status_code == 404
    assert client.get(f"/api/recruiter/applications/{app['id']}/candidate", headers=hh2).status_code == 404


def test_candidate_status_rules(client, db):
    _co, rh, _hh, ch, _job, app = _pipeline_to_interview(client, db)
    assert client.patch(f"/api/applications/{app['id']}", headers=ch, json={"status": "shortlisted"}).status_code == 409
    assert client.patch(f"/api/applications/{app['id']}", headers=ch, json={"status": "withdrawn"}).json()["status"] == "withdrawn"
    assert client.patch(f"/api/applications/{app['id']}", headers=rh, json={"status": "shortlisted"}).status_code == 409
