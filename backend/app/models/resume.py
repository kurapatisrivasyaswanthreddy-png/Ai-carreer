import uuid
from typing import Any

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin
from app.database.types import Embedding


class Skill(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "skills"

    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False, default="technical")
    aliases: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    related: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    learning_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    source: Mapped[str] = mapped_column(String(120), nullable=False, default="project-taxonomy")


class Resume(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "resumes"

    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    current_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    versions: Mapped[list["ResumeVersion"]] = relationship(
        back_populates="resume", order_by="ResumeVersion.version", cascade="all, delete-orphan"
    )


class ResumeVersion(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "resume_versions"
    __table_args__ = (UniqueConstraint("resume_id", "version"),)

    resume_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    raw_text: Mapped[str | None] = mapped_column(Text)
    parsed: Mapped[dict[str, Any] | None] = mapped_column(JSONB)       # extractor output
    corrections: Mapped[dict[str, Any] | None] = mapped_column(JSONB)  # candidate edits
    analysis: Mapped[dict[str, Any] | None] = mapped_column(JSONB)     # scores, gaps, tips
    quality_score: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="uploaded")  # uploaded|analyzed|failed
    embedding: Mapped[list[float] | None] = mapped_column(Embedding())

    resume: Mapped[Resume] = relationship(back_populates="versions")


class ExtractedSkill(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "extracted_skills"
    __table_args__ = (UniqueConstraint("resume_version_id", "skill_id"),)

    resume_version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("resume_versions.id", ondelete="CASCADE"), index=True, nullable=False
    )
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"), nullable=False)
    evidence: Mapped[str] = mapped_column(Text, nullable=False)
    section: Mapped[str | None] = mapped_column(String(64))
    confidence: Mapped[float] = mapped_column(Float, nullable=False)

    skill: Mapped[Skill] = relationship()


class CandidateSkill(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "candidate_skills"
    __table_args__ = (UniqueConstraint("user_id", "skill_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"), nullable=False)
    proficiency: Mapped[int] = mapped_column(Integer, nullable=False, default=2)  # 1 beginner … 4 expert
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="resume")  # resume|self|roadmap|certification
    years: Mapped[float | None] = mapped_column(Float)

    skill: Mapped[Skill] = relationship()
