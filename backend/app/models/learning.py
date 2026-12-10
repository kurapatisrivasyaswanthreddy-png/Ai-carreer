import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin


class LearningResource(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "learning_resources"

    skill_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("skills.id", ondelete="SET NULL"), index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    url: Mapped[str] = mapped_column(String(500), unique=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(120), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(32), nullable=False)  # documentation|course|tutorial|book
    is_free: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    level: Mapped[str] = mapped_column(String(16), nullable=False, default="beginner")


class LearningRoadmap(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "learning_roadmaps"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    target_role: Mapped[str] = mapped_column(String(200), nullable=False)
    target_job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("jobs.id", ondelete="SET NULL"))
    weekly_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    total_weeks: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")  # active|archived|completed
    rationale: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)

    modules: Mapped[list["RoadmapModule"]] = relationship(
        back_populates="roadmap", order_by="RoadmapModule.week", cascade="all, delete-orphan"
    )


class RoadmapModule(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "roadmap_modules"

    roadmap_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learning_roadmaps.id", ondelete="CASCADE"), index=True, nullable=False)
    week: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    skill_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("skills.id", ondelete="SET NULL"))
    objectives: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    prerequisites: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    project: Mapped[str | None] = mapped_column(Text)
    study_hours: Mapped[float] = mapped_column(Float, nullable=False)

    roadmap: Mapped[LearningRoadmap] = relationship(back_populates="modules")
    tasks: Mapped[list["RoadmapTask"]] = relationship(back_populates="module", order_by="RoadmapTask.position", cascade="all, delete-orphan")


class RoadmapTask(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "roadmap_tasks"

    module_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("roadmap_modules.id", ondelete="CASCADE"), index=True, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    task_type: Mapped[str] = mapped_column(String(32), nullable=False)  # study|practice|project|review
    resource_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("learning_resources.id", ondelete="SET NULL"))
    estimated_hours: Mapped[float] = mapped_column(Float, nullable=False)
    is_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)

    module: Mapped[RoadmapModule] = relationship(back_populates="tasks")
    resource: Mapped[LearningResource | None] = relationship()
