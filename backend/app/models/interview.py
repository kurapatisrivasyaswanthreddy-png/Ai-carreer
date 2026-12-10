import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin


# ---- Candidate practice interviews (Interview Intelligence Agent) ----
class InterviewSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "interview_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    target_role: Mapped[str] = mapped_column(String(200), nullable=False)
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("jobs.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="in_progress")  # in_progress|completed
    overall_score: Mapped[float | None] = mapped_column(Float)
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    questions: Mapped[list["InterviewQuestion"]] = relationship(
        back_populates="session", order_by="InterviewQuestion.position", cascade="all, delete-orphan"
    )


class InterviewQuestion(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "interview_questions"

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("interview_sessions.id", ondelete="CASCADE"), index=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False)  # technical|hr|resume|coding|scenario
    skill: Mapped[str | None] = mapped_column(String(120))
    difficulty: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    question: Mapped[str] = mapped_column(Text, nullable=False)
    reference_points: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)  # rubric key points
    source: Mapped[str] = mapped_column(String(120), nullable=False)

    session: Mapped[InterviewSession] = relationship(back_populates="questions")
    answer: Mapped["InterviewAnswer | None"] = relationship(back_populates="question", uselist=False, cascade="all, delete-orphan")


class InterviewAnswer(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "interview_answers"

    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("interview_questions.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    answer_text: Mapped[str] = mapped_column(Text, nullable=False)

    question: Mapped[InterviewQuestion] = relationship(back_populates="answer")
    feedback: Mapped["InterviewFeedback | None"] = relationship(back_populates="answer", uselist=False, cascade="all, delete-orphan")


class InterviewFeedback(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "interview_feedback"

    answer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("interview_answers.id", ondelete="CASCADE"), unique=True, nullable=False)
    technical_accuracy: Mapped[float] = mapped_column(Float, nullable=False)
    relevance: Mapped[float] = mapped_column(Float, nullable=False)
    clarity: Mapped[float] = mapped_column(Float, nullable=False)
    completeness: Mapped[float] = mapped_column(Float, nullable=False)
    problem_solving: Mapped[float] = mapped_column(Float, nullable=False)
    overall: Mapped[float] = mapped_column(Float, nullable=False)
    covered_points: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    missed_points: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    suggestions: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    evaluator_version: Mapped[str] = mapped_column(String(64), nullable=False)

    answer: Mapped[InterviewAnswer] = relationship(back_populates="feedback")


# ---- Recruitment interviews (recruiter / HR) ----
class Interview(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "interviews"

    application_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True, nullable=False)
    round_name: Mapped[str] = mapped_column(String(120), nullable=False)
    interviewer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="scheduled")  # scheduled|completed|cancelled
    rating: Mapped[float | None] = mapped_column(Float)  # 1–5, human interviewer
    assessment: Mapped[str | None] = mapped_column(Text)
    recommendation: Mapped[str | None] = mapped_column(String(32))  # strong_yes|yes|no|strong_no

    schedules: Mapped[list["InterviewSchedule"]] = relationship(back_populates="interview", cascade="all, delete-orphan")


class InterviewSchedule(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "interview_schedules"
    __table_args__ = (UniqueConstraint("interview_id", "starts_at"),)

    interview_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), index=True, nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=45)
    location_or_link: Mapped[str | None] = mapped_column(String(500))
    scheduled_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    interview: Mapped[Interview] = relationship(back_populates="schedules")
