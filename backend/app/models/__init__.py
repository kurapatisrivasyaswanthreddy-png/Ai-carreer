"""Import every model here so Alembic autogenerate and metadata see them."""

from app.models.agent import (
    Agent,
    AgentError,
    AgentExecution,
    AgentMessage,
    AgentMetric,
    AgentOutput,
    AgentStatus,
    AgentTask,
    AgentValidation,
    AgentWorkflow,
)
from app.models.application import TERMINAL_STATUSES, Application, ApplicationStatus, ApplicationStatusHistory
from app.models.audit_log import AuditLog
from app.models.career import CareerRecommendation, Notification
from app.models.interview import (
    Interview,
    InterviewAnswer,
    InterviewFeedback,
    InterviewQuestion,
    InterviewSchedule,
    InterviewSession,
)
from app.models.job import Job, JobMatch, JobSkill, JobStatus, SavedJob, VerificationStatus
from app.models.learning import LearningResource, LearningRoadmap, RoadmapModule, RoadmapTask
from app.models.recruitment import (
    EmailDeliveryLog,
    EmailNotification,
    Offer,
    OfferResponse,
    OfferStatus,
    OfferTemplate,
    SelectionApproval,
)
from app.models.resume import CandidateSkill, ExtractedSkill, Resume, ResumeVersion, Skill
from app.models.training import (
    AgentFeedback,
    BenchmarkResult,
    Dataset,
    DatasetVersion,
    KnowledgeChunk,
    KnowledgeDocument,
    ModelEvaluation,
    ModelRegistry,
    TrainingJob,
    TrainingRun,
)
from app.models.user import (
    SELF_REGISTERABLE_ROLES,
    STAFF_ROLES,
    CandidateConsent,
    CandidateProfile,
    Company,
    PasswordResetToken,
    RecruiterProfile,
    RevokedToken,
    User,
    UserRole,
)

__all__ = [name for name in dir() if not name.startswith("_")]
