import uuid

from sqlalchemy.orm import Session

from app.models.career import Notification


def notify(db: Session, user_id: uuid.UUID, kind: str, title: str, body: str, link: str | None = None) -> Notification:
    n = Notification(user_id=user_id, kind=kind, title=title, body=body, link=link)
    db.add(n)
    return n
