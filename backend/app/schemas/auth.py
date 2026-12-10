import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.user import UserRole


def _password_rules(value: str) -> str:
    if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
        raise ValueError("Password must contain at least one letter and one number")
    return value


def _clean_name(value: str) -> str:
    value = " ".join(value.split())
    if len(value) < 2:
        raise ValueError("Full name must contain at least 2 characters")
    return value


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    # Only self-registerable roles are accepted; HR/admin are provisioned.
    role: Literal["candidate", "recruiter"] = "candidate"
    # Explicit consent for AI analysis of the user's data; can be withdrawn later in settings.
    consent_ai_processing: bool = True

    @field_validator("full_name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        return _clean_name(v)
    @field_validator("password")
    @classmethod
    def _v_password(cls, v: str) -> str:
        return _password_rules(v)

    @field_validator("email")
    @classmethod
    def _lower_email(cls, value: str) -> str:
        return value.lower()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _lower_email(cls, value: str) -> str:
        return value.lower()


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _v_password(cls, v: str) -> str:
        return _password_rules(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _v_password(cls, v: str) -> str:
        return _password_rules(v)


class StaffCreateRequest(BaseModel):
    """Admin-only: provision recruiter, HR or admin accounts."""

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    role: Literal["recruiter", "hr", "admin"]
    password: str = Field(min_length=12, max_length=128)
    company_id: uuid.UUID | None = None

    @field_validator("full_name")
    @classmethod
    def _v_name(cls, v: str) -> str:
        return _clean_name(v)
    @field_validator("password")
    @classmethod
    def _v_password(cls, v: str) -> str:
        return _password_rules(v)

    @field_validator("email")
    @classmethod
    def _lower_email(cls, value: str) -> str:
        return value.lower()


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    role: UserRole
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserRead


class MessageResponse(BaseModel):
    message: str
