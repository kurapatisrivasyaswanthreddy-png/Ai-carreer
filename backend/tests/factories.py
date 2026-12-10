"""Helpers to build realistic test fixtures (users, companies, resumes as real PDF/DOCX files)."""

from __future__ import annotations

import io
from datetime import date, timedelta

from app.core.security import hash_password
from app.models.user import Company, RecruiterProfile, User, UserRole

RESUME_TEXT = """Asha Rao
asha.rao@example.com | +91 98765 43210 | linkedin.com/in/asha-rao | github.com/asharao

Summary
Backend developer with 4 years of experience building REST APIs and data pipelines in Python.

Skills
Python, Django, FastAPI, PostgreSQL, SQL, Docker, Git, REST APIs, Pandas, Linux

Experience
Software Engineer | Orbit Software | Jan 2021 - Present
- Built REST APIs with FastAPI serving 20,000 users, reducing latency by 35%
- Automated deployment with Docker and GitHub Actions, saving 6 hours per week
Junior Developer | Northwind Labs | Jun 2019 - Dec 2020
- Developed Django admin tools used by 40 staff
- Reduced report generation time by 50% using Pandas

Education
B.Tech in Computer Science, State University, 2019

Projects
Expense Tracker
Built a personal finance app with Django and PostgreSQL; 500 monthly users.

Certifications
- PCEP – Certified Entry-Level Python Programmer (2020)
"""


def pdf_bytes(text: str = RESUME_TEXT) -> bytes:
    from fpdf import FPDF

    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)
    for line in text.replace("–", "-").splitlines():
        pdf.multi_cell(0, 5, line or " ", new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


def docx_bytes(text: str = RESUME_TEXT) -> bytes:
    import docx

    d = docx.Document()
    for line in text.splitlines():
        d.add_paragraph(line)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def make_user(db, email: str, role: UserRole, company: Company | None = None, password: str = "s3curePass!", name: str = "Test User") -> User:
    u = User(email=email, hashed_password=hash_password(password), full_name=name, role=role)
    db.add(u)
    db.flush()
    if role in (UserRole.HR, UserRole.RECRUITER):
        db.add(RecruiterProfile(user_id=u.id, company_id=company.id if company else None))
    db.commit()
    return u


def login(client, email: str, password: str = "s3curePass!") -> dict[str, str]:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def register_candidate(client, email="asha@example.com", name="Asha Rao") -> dict[str, str]:
    r = client.post("/api/auth/register", json={"email": email, "password": "s3curePass1", "full_name": name})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def upload_resume(client, headers, data: bytes | None = None, filename="resume.pdf"):
    r = client.post("/api/resumes/upload", headers=headers, files={"file": (filename, data or pdf_bytes(), "application/octet-stream")})
    assert r.status_code == 201, r.text
    return r.json()


def job_payload(**over):
    base = {
        "title": "Backend Python Developer",
        "description": "We are hiring a backend developer to build REST APIs with Python, FastAPI and PostgreSQL. Docker and Git are used daily. Experience with Kubernetes is a plus.",
        "location": "Bengaluru", "employment_type": "full_time", "experience_min": 2, "experience_max": 6,
        "salary_min": 1200000, "salary_max": 1800000, "salary_currency": "INR",
        "application_deadline": (date.today() + timedelta(days=30)).isoformat(),
        "required_skills": ["Python", "FastAPI", "PostgreSQL", "Docker"], "preferred_skills": ["Kubernetes"], "critical_skills": ["Python"],
    }
    return {**base, **over}


def company_setup(db, client, name="Orbit Software"):
    co = Company(name=name, is_verified=True)
    db.add(co)
    db.commit()
    rec = make_user(db, f"recruiter@{name.split()[0].lower()}.com", UserRole.RECRUITER, co, name="Ravi Recruiter")
    hr = make_user(db, f"hr@{name.split()[0].lower()}.com", UserRole.HR, co, name="Hema HR")
    return co, login(client, rec.email), login(client, hr.email), rec, hr
