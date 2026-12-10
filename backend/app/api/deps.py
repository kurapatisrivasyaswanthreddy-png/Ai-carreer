"""Shared FastAPI dependencies: database session, current user, role guards, pagination."""

import uuid
from collections.abc import Callable
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.database.session import get_db
from app.models.user import RevokedToken, User, UserRole

DbSession = Annotated[Session, Depends(get_db)]

_bearer = HTTPBearer(auto_error=False)

_CREDENTIALS_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_token_payload(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> dict:
    if credentials is None:
        raise _CREDENTIALS_ERROR
    try:
        return decode_access_token(credentials.credentials)
    except jwt.PyJWTError:
        raise _CREDENTIALS_ERROR from None


def get_current_user(db: DbSession, payload: Annotated[dict, Depends(get_token_payload)], request: Request) -> User:
    try:
        user_id = uuid.UUID(payload["sub"])
    except (ValueError, KeyError):
        raise _CREDENTIALS_ERROR from None
    jti = payload.get("jti")
    if jti and db.get(RevokedToken, jti) is not None:
        raise _CREDENTIALS_ERROR
    user = db.get(User, user_id)
    if user is None or not user.is_active or payload.get("ver", 0) != user.token_version:
        raise _CREDENTIALS_ERROR
    request.state.user_id = user.id
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: UserRole) -> Callable[..., User]:
    """Dependency factory: allow only users whose role is in `roles`."""

    def _guard(user: CurrentUser) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user

    return _guard


CandidateUser = Annotated[User, Depends(require_roles(UserRole.CANDIDATE))]
RecruiterOrHR = Annotated[User, Depends(require_roles(UserRole.RECRUITER, UserRole.HR))]
HRUser = Annotated[User, Depends(require_roles(UserRole.HR))]
AdminUser = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
StaffOrAdmin = Annotated[User, Depends(require_roles(UserRole.RECRUITER, UserRole.HR, UserRole.ADMIN))]


class Pagination(BaseModel):
    limit: int
    offset: int


def pagination(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0)) -> Pagination:
    return Pagination(limit=limit, offset=offset)


Page = Annotated[Pagination, Depends(pagination)]


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None
