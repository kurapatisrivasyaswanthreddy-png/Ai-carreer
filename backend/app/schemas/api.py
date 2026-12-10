"""Request bodies for the domain API. Response shapes are dicts built by services so they match agent outputs."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl, field_validator, model_validator


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    headline: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    location: str | None = Field(default=None, max_length=200)
    years_experience: float | None = Field(default=None, ge=0, le=60)
    education_level: str | None = Field(default=None, max_length=80)
    target_roles: list[str] | None = Field(default=None, max_length=10)
    career_goals: str | None = Field(default=None, max_length=2000)
    weekly_study_hours: int | None = Field(default=None, ge=2, le=60)
    linkedin_url: HttpUrl | None = None
    github_url: HttpUrl | None = None


class ConsentUpdate(BaseModel):
    consent_type: Literal["profile_visible_to_recruiters", "ai_processing", "training_data_use", "email_communication"]
    granted: bool


class SkillsUpdate(BaseModel):
    skills: list[str] = Field(max_length=100)


class ResumeCorrections(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    summary: str | None = Field(default=None, max_length=3000)
    skills: list[str] | None = Field(default=None, max_length=100)
    experience_months: int | None = Field(default=None, ge=0, le=720)
    highest_education: Literal["doctorate", "master", "bachelor", "diploma", "secondary"] | None = None
    certifications: list[str] | None = Field(default=None, max_length=50)
    achievements: list[str] | None = Field(default=None, max_length=50)


class JobCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=30, max_length=20000)
    location: str | None = Field(default=None, max_length=200)
    is_remote: bool = False
    employment_type: Literal["full_time", "part_time", "contract", "internship", "temporary"] = "full_time"
    category: str | None = Field(default=None, max_length=80)
    experience_min: float = Field(default=0, ge=0, le=40)
    experience_max: float | None = Field(default=None, ge=0, le=50)
    salary_min: float | None = Field(default=None, ge=0)
    salary_max: float | None = Field(default=None, ge=0)
    salary_currency: str | None = Field(default=None, pattern="^[A-Z]{3}$")
    application_deadline: date | None = None
    application_url: HttpUrl | None = None
    required_skills: list[str] = Field(default_factory=list, max_length=40)
    preferred_skills: list[str] = Field(default_factory=list, max_length=40)
    critical_skills: list[str] = Field(default_factory=list, max_length=10)
    status: Literal["draft", "open"] = "open"

    @model_validator(mode="after")
    def _ranges(self):
        if self.experience_max is not None and self.experience_max < self.experience_min:
            raise ValueError("experience_max must be ≥ experience_min")
        if self.salary_min is not None and self.salary_max is not None and self.salary_max < self.salary_min:
            raise ValueError("salary_max must be ≥ salary_min")
        if (self.salary_min is not None or self.salary_max is not None) and not self.salary_currency:
            raise ValueError("salary_currency is required when a salary is given")
        if self.application_deadline and self.application_deadline < date.today():
            raise ValueError("application_deadline must not be in the past")
        return self


class JobUpdate(BaseModel):
    status: Literal["draft", "open", "closed"] | None = None
    application_deadline: date | None = None
    description: str | None = Field(default=None, min_length=30, max_length=20000)


class MatchRequest(BaseModel):
    job_ids: list[uuid.UUID] | None = Field(default=None, max_length=100)
    limit: int = Field(default=20, ge=1, le=100)


class SkillAnalyzeRequest(BaseModel):
    job_id: uuid.UUID | None = None
    career_path: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def _one(self):
        if not self.job_id and not self.career_path:
            raise ValueError("Provide job_id or career_path")
        return self


class RoadmapRequest(SkillAnalyzeRequest):
    weekly_hours: int | None = Field(default=None, ge=2, le=60)


class TaskUpdate(BaseModel):
    is_completed: bool
    notes: str | None = Field(default=None, max_length=2000)


class InterviewGenerate(BaseModel):
    target_role: str = Field(default="Software Developer", min_length=2, max_length=200)
    job_id: uuid.UUID | None = None
    count: int = Field(default=8, ge=3, le=15)


class InterviewEvaluate(BaseModel):
    question_id: uuid.UUID
    answer: str = Field(min_length=1, max_length=10000)


class ApplicationCreate(BaseModel):
    job_id: uuid.UUID
    cover_letter: str | None = Field(default=None, max_length=5000)
    save_only: bool = False


class ApplicationUpdate(BaseModel):
    status: Literal["applied", "under_review", "shortlisted", "interview", "rejected", "withdrawn"] | None = None
    note: str | None = Field(default=None, max_length=500)
    candidate_notes: str | None = Field(default=None, max_length=5000)
    recruiter_notes: str | None = Field(default=None, max_length=5000)
    follow_up_at: datetime | None = None


class CompanyUpsert(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    website: HttpUrl | None = None
    industry: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    hr_contact_email: EmailStr | None = None


class InterviewSchedule(BaseModel):
    application_id: uuid.UUID
    round_name: str = Field(min_length=2, max_length=120)
    starts_at: datetime
    duration_minutes: int = Field(default=45, ge=15, le=480)
    location_or_link: str | None = Field(default=None, max_length=500)
    interviewer_id: uuid.UUID | None = None

    @field_validator("starts_at")
    @classmethod
    def _future(cls, v: datetime):
        if v.tzinfo is None:
            raise ValueError("starts_at must include a timezone")
        return v


class InterviewAssessment(BaseModel):
    status: Literal["completed", "cancelled"]
    rating: float | None = Field(default=None, ge=1, le=5)
    assessment: str | None = Field(default=None, max_length=5000)
    recommendation: Literal["strong_yes", "yes", "no", "strong_no"] | None = None


class SelectionDecision(BaseModel):
    decision: Literal["approved", "rejected"] = "approved"
    justification: str = Field(min_length=10, max_length=5000)
    evidence_reviewed: dict[str, Any] = Field(default_factory=dict)


class TemplateCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    body: str = Field(min_length=50, max_length=20000)
    employment_conditions: str = Field(min_length=20, max_length=20000)


class OfferGenerate(BaseModel):
    application_id: uuid.UUID
    template_id: uuid.UUID
    designation: str = Field(min_length=2, max_length=200)
    salary_amount: float = Field(gt=0)
    salary_currency: str = Field(pattern="^[A-Z]{3}$")
    salary_period: Literal["annual", "monthly"] = "annual"
    joining_date: date
    reporting_location: str = Field(min_length=2, max_length=300)
    response_deadline: date
    hr_contact_name: str = Field(min_length=2, max_length=120)
    hr_contact_email: EmailStr


class OfferRespond(BaseModel):
    decision: Literal["accepted", "declined"]
    reason: str | None = Field(default=None, max_length=2000)
    confirm_reviewed_terms: bool

    @field_validator("confirm_reviewed_terms")
    @classmethod
    def _must_confirm(cls, v: bool):
        if not v:
            raise ValueError("You must confirm you have reviewed the full offer and employment conditions")
        return v


class WorkflowRun(BaseModel):
    workflow_type: str = Field(max_length=64)
    params: dict[str, Any] = Field(default_factory=dict)
    run_async: bool = False
    idempotency_key: str | None = Field(default=None, max_length=128)


class DatasetCreate(BaseModel):
    kind: Literal["resume_sections_synthetic"] = "resume_sections_synthetic"
    n_resumes: int = Field(default=400, ge=50, le=5000)
    seed: int = 13


class TrainingJobCreate(BaseModel):
    agent_id: str = "agent_01_resume_intelligence"
    model_name: str = "resume_section_classifier"
    dataset_version_id: uuid.UUID
    params: dict[str, float] = Field(default_factory=lambda: {"C": 4.0})


class FeedbackCreate(BaseModel):
    agent_id: str
    task_id: uuid.UUID | None = None
    original_output: dict[str, Any] = Field(default_factory=dict)
    corrected_output: dict[str, Any] | None = None
    category: Literal["incorrect", "incomplete", "biased", "unclear", "other"]
    comment: str | None = Field(default=None, max_length=5000)


class FeedbackReview(BaseModel):
    review_status: Literal["accepted", "rejected"]
    use_for_training: bool = False


class AssistantAsk(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


class UserAdminUpdate(BaseModel):
    is_active: bool | None = None
    company_id: uuid.UUID | None = None


class JobModeration(BaseModel):
    action: Literal["verify", "flag", "remove", "restore"]
    reason: str | None = Field(default=None, max_length=1000)


class JobImport(BaseModel):
    source: Literal["remotive"] = "remotive"
    search: str | None = Field(default=None, max_length=100)
    limit: int = Field(default=30, ge=1, le=100)
