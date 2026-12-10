import html as html_lib
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession, client_ip, get_token_payload
from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.core.security import create_access_token, hash_password, hash_token, new_reset_token, verify_password
from app.email import sender
from app.models.user import CandidateConsent, CandidateProfile, PasswordResetToken, RecruiterProfile, RevokedToken, User, UserRole
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    MessageResponse,
    PasswordResetConfirm,
    PasswordResetRequest,
    RegisterRequest,
    TokenResponse,
    UserRead,
)
from app.services.audit import record_event

router = APIRouter(prefix="/auth", tags=["auth"])


def _token_response(user: User) -> TokenResponse:
    token, expires_in = create_access_token(user.id, user.role.value, user.token_version)
    return TokenResponse(access_token=token, expires_in=expires_in, user=UserRead.model_validate(user))


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("register"))],
)
def register(payload: RegisterRequest, request: Request, db: DbSession) -> TokenResponse:
    user = User(
        email=payload.email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        role=UserRole(payload.role),
        last_login_at=datetime.now(UTC),
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists") from None

    if user.role == UserRole.CANDIDATE:
        db.add(CandidateProfile(user_id=user.id))
    else:
        db.add(RecruiterProfile(user_id=user.id))
    now = datetime.now(UTC)
    db.add(CandidateConsent(user_id=user.id, consent_type="ai_processing", granted=payload.consent_ai_processing,
                            granted_at=now if payload.consent_ai_processing else None, revoked_at=None if payload.consent_ai_processing else now))
    record_event(db, "auth.register", user_id=user.id, ip_address=client_ip(request), details={"role": user.role.value})
    db.commit()
    db.refresh(user)
    return _token_response(user)


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(rate_limit("login"))])
def login(payload: LoginRequest, request: Request, db: DbSession) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email))
    password_ok = verify_password(payload.password, user.hashed_password if user else None)

    if user is None or not password_ok or not user.is_active:
        record_event(db, "auth.login_failed", user_id=user.id if user else None, ip_address=client_ip(request))
        db.commit()
        # Same message for unknown email and wrong password to avoid account enumeration.
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Incorrect email or password", headers={"WWW-Authenticate": "Bearer"}
        )

    user.last_login_at = datetime.now(UTC)
    record_event(db, "auth.login", user_id=user.id, ip_address=client_ip(request))
    db.commit()
    return _token_response(user)


@router.post("/logout", response_model=MessageResponse)
def logout(user: CurrentUser, payload: Annotated[dict, Depends(get_token_payload)], request: Request, db: DbSession):
    db.merge(RevokedToken(jti=payload["jti"], expires_at=datetime.fromtimestamp(payload["exp"], UTC)))
    record_event(db, "auth.logout", user_id=user.id, ip_address=client_ip(request))
    db.commit()
    return MessageResponse(message="Logged out")


@router.post("/logout-all", response_model=MessageResponse)
def logout_all(user: CurrentUser, request: Request, db: DbSession):
    user.token_version += 1
    record_event(db, "auth.logout_all", user_id=user.id, ip_address=client_ip(request))
    db.commit()
    return MessageResponse(message="All sessions ended")


@router.get("/me", response_model=UserRead)
def me(user: CurrentUser) -> User:
    return user


@router.post("/change-password", response_model=TokenResponse)
def change_password(body: ChangePasswordRequest, user: CurrentUser, request: Request, db: DbSession):
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is incorrect")
    user.hashed_password = hash_password(body.new_password)
    user.token_version += 1  # invalidate other sessions
    record_event(db, "auth.password_changed", user_id=user.id, ip_address=client_ip(request))
    db.commit()
    return _token_response(user)


_RESET_MESSAGE = "If an account exists for that email, a reset link has been sent."


@router.post("/password-reset/request", response_model=MessageResponse, dependencies=[Depends(rate_limit("pwreset", 5))])
def request_password_reset(body: PasswordResetRequest, request: Request, db: DbSession):
    settings = get_settings()
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user is not None and user.is_active:
        raw, digest = new_reset_token()
        db.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
            .values(used_at=datetime.now(UTC))
        )
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=digest,
                expires_at=datetime.now(UTC) + timedelta(minutes=settings.password_reset_expire_minutes),
            )
        )
        link = f"{settings.frontend_url}/reset-password?token={raw}"
        text = (
            f"Hello {user.full_name},\n\nUse this link to reset your password. It expires in "
            f"{settings.password_reset_expire_minutes} minutes:\n{link}\n\nIf you did not ask for this, ignore this email."
        )
        html = f"<p>Hello {html_lib.escape(user.full_name)},</p><p><a href=\"{html_lib.escape(link)}\">Reset your password</a> (expires in {settings.password_reset_expire_minutes} minutes).</p>"
        result = sender.send(user.email, "Reset your password", text, html)
        record_event(db, "auth.password_reset_requested", user_id=user.id, ip_address=client_ip(request), details={"email_status": result.status})
        db.commit()
    return MessageResponse(message=_RESET_MESSAGE)


@router.post("/password-reset/confirm", response_model=MessageResponse, dependencies=[Depends(rate_limit("pwreset-confirm", 10))])
def confirm_password_reset(body: PasswordResetConfirm, request: Request, db: DbSession):
    record = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(body.token)).with_for_update())
    now = datetime.now(UTC)
    if record is None or record.used_at is not None or record.expires_at < now:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid or has expired")
    user = db.get(User, record.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This reset link is invalid or has expired")
    record.used_at = now
    user.hashed_password = hash_password(body.new_password)
    user.token_version += 1
    record_event(db, "auth.password_reset", user_id=user.id, ip_address=client_ip(request))
    db.commit()
    return MessageResponse(message="Password updated. You can now log in.")
