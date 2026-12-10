import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog


def record_event(
    db: Session,
    action: str,
    *,
    user_id: uuid.UUID | None = None,
    ip_address: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Add an audit entry to the current transaction (caller commits)."""
    db.add(AuditLog(user_id=user_id, action=action, ip_address=ip_address, details=details or {}))
