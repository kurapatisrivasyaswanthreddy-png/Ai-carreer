from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import delete, func, select, update

from app.api.deps import CandidateUser, CurrentUser, DbSession, Page, client_ip
from app.models.career import Notification
from app.models.resume import ResumeVersion, Resume
from app.models.user import CandidateConsent, CandidateProfile, User, UserRole
from app.schemas.api import ConsentUpdate, ProfileUpdate, SkillsUpdate
from app.services import storage
from app.services.audit import record_event
from app.services.skills import candidate_skill_names, set_candidate_skills

router = APIRouter(tags=["profile"])
CONSENT_TYPES = ["ai_processing", "profile_visible_to_recruiters", "training_data_use", "email_communication"]


def _profile_dict(user, profile):
    d = {"id": str(user.id), "email": user.email, "full_name": user.full_name, "role": user.role.value}
    if profile is not None:
        d.update({k: getattr(profile, k) for k in ("headline", "phone", "location", "years_experience", "education_level", "target_roles", "career_goals",
                                                    "weekly_study_hours", "linkedin_url", "github_url")})
    return d


@router.get("/profile")
def get_profile(user: CurrentUser, db: DbSession):
    profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user.id)) if user.role == UserRole.CANDIDATE else None
    out = _profile_dict(user, profile)
    if user.role == UserRole.CANDIDATE:
        out["skills"] = sorted(candidate_skill_names(db, user.id))
    if user.staff_profile:
        out["company_id"] = str(user.staff_profile.company_id) if user.staff_profile.company_id else None
    return out


@router.patch("/profile")
def update_profile(body: ProfileUpdate, user: CurrentUser, db: DbSession):
    data = body.model_dump(exclude_unset=True, mode="json")
    if "full_name" in data:
        user.full_name = " ".join(data.pop("full_name").split())
    profile = None
    if user.role == UserRole.CANDIDATE:
        profile = db.scalar(select(CandidateProfile).where(CandidateProfile.user_id == user.id))
        if profile is None:
            profile = CandidateProfile(user_id=user.id)
            db.add(profile)
        for k, v in data.items():
            setattr(profile, k, v)
    db.commit()
    return _profile_dict(user, profile)


@router.put("/profile/skills")
def set_skills(body: SkillsUpdate, user: CandidateUser, db: DbSession):
    from app.models.resume import CandidateSkill

    db.query(CandidateSkill).filter(CandidateSkill.user_id == user.id, CandidateSkill.source == "self").delete()
    stored = set_candidate_skills(db, user.id, body.skills, "self")
    db.commit()
    unknown = [s for s in body.skills if s not in stored and s.lower() not in {x.lower() for x in stored}]
    return {"skills": sorted(candidate_skill_names(db, user.id)), "unrecognised": unknown}


@router.get("/profile/consents")
def get_consents(user: CurrentUser, db: DbSession):
    rows = {c.consent_type: c for c in db.scalars(select(CandidateConsent).where(CandidateConsent.user_id == user.id))}
    return [{"consent_type": t, "granted": rows[t].granted if t in rows else None, "updated_at": rows[t].updated_at.isoformat() if t in rows else None} for t in CONSENT_TYPES]


@router.put("/profile/consents")
def set_consent(body: ConsentUpdate, user: CurrentUser, request: Request, db: DbSession):
    c = db.scalar(select(CandidateConsent).where(CandidateConsent.user_id == user.id, CandidateConsent.consent_type == body.consent_type))
    now = datetime.now(UTC)
    if c is None:
        c = CandidateConsent(user_id=user.id, consent_type=body.consent_type, granted=body.granted)
        db.add(c)
    c.granted = body.granted
    if body.granted:
        c.granted_at, c.revoked_at = now, None
    else:
        c.revoked_at = now
    record_event(db, "consent.updated", user_id=user.id, ip_address=client_ip(request), details={"type": body.consent_type, "granted": body.granted})
    db.commit()
    return {"consent_type": c.consent_type, "granted": c.granted}


@router.get("/notifications")
def list_notifications(user: CurrentUser, db: DbSession, page: Page, unread_only: bool = False):
    q = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        q = q.where(Notification.is_read.is_(False))
    rows = db.scalars(q.order_by(Notification.created_at.desc()).limit(page.limit).offset(page.offset)).all()
    unread = db.scalar(select(func.count(Notification.id)).where(Notification.user_id == user.id, Notification.is_read.is_(False)))
    return {"unread": unread, "items": [{"id": str(n.id), "kind": n.kind, "title": n.title, "body": n.body, "link": n.link, "is_read": n.is_read,
                                         "created_at": n.created_at.isoformat()} for n in rows]}


@router.post("/notifications/read-all")
def read_all(user: CurrentUser, db: DbSession):
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.is_read.is_(False)).values(is_read=True, read_at=datetime.now(UTC)))
    db.commit()
    return {"message": "ok"}


@router.delete("/profile", status_code=status.HTTP_200_OK)
def delete_account(user: CurrentUser, request: Request, db: DbSession, confirm: str = ""):
    """Right to erasure: deletes the account and all personal data (resumes and files included)."""
    if confirm != "DELETE":
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pass ?confirm=DELETE to permanently delete your account")
    if user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Admin accounts must be removed by another admin")
    paths = db.scalars(select(ResumeVersion.storage_path).join(Resume).where(Resume.candidate_id == user.id)).all()
    record_event(db, "account.deleted", user_id=None, ip_address=client_ip(request), details={"deleted_user_id": str(user.id), "role": user.role.value})
    from sqlalchemy.exc import IntegrityError

    try:
        db.execute(delete(User).where(User.id == user.id))  # DB-level cascades remove dependent personal data
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This account has recruitment decisions on record and must be deactivated by an administrator instead") from None
    for p in paths:
        storage.delete(p)
    return {"message": "Your account and personal data have been deleted."}
