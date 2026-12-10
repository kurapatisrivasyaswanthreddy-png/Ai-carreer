"""Email transport.

`smtp`: sends through the configured SMTP server (Gmail with an app password works: smtp.gmail.com:587, TLS).
`log`:  development default. The message is stored and marked `logged`, never reported as delivered.
"""

from __future__ import annotations

import mimetypes
import smtplib
import ssl
import uuid
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import make_msgid
from pathlib import Path

from app.core.config import get_settings


@dataclass
class SendResult:
    status: str  # sent | logged | failed
    provider: str
    message_id: str | None
    detail: str | None = None


def build_message(to: str, subject: str, text: str, html: str, attachment: Path | None = None) -> EmailMessage:
    settings = get_settings()
    msg = EmailMessage()
    msg["From"] = settings.email_from
    msg["To"] = to
    msg["Subject"] = subject
    msg["Message-ID"] = make_msgid(domain="aicip.local")
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    if attachment is not None:
        ctype, _ = mimetypes.guess_type(attachment.name)
        maintype, subtype = (ctype or "application/octet-stream").split("/", 1)
        msg.add_attachment(attachment.read_bytes(), maintype=maintype, subtype=subtype, filename=attachment.name)
    return msg


def send(to: str, subject: str, text: str, html: str, attachment: Path | None = None) -> SendResult:
    settings = get_settings()
    msg = build_message(to, subject, text, html, attachment)
    if settings.email_backend == "log":
        out = settings.storage_dir / "outbox"
        out.mkdir(parents=True, exist_ok=True)
        (out / f"{uuid.uuid4().hex}.eml").write_bytes(bytes(msg))
        return SendResult("logged", "log", msg["Message-ID"], "Email backend is 'log'; message stored, not delivered")
    if not settings.smtp_host:
        return SendResult("failed", "smtp", None, "SMTP_HOST is not configured")
    try:
        if settings.smtp_use_ssl:
            server: smtplib.SMTP = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=20, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20)
        with server:
            if settings.smtp_use_tls and not settings.smtp_use_ssl:
                server.starttls(context=ssl.create_default_context())
            if settings.smtp_username and settings.smtp_password:
                server.login(settings.smtp_username, settings.smtp_password)
            refused = server.send_message(msg)
        if refused:
            return SendResult("failed", "smtp", msg["Message-ID"], f"Recipients refused: {list(refused)}")
        return SendResult("sent", "smtp", msg["Message-ID"])
    except (smtplib.SMTPException, OSError) as exc:
        # Never include credentials; exception text from smtplib does not contain the password.
        return SendResult("failed", "smtp", None, f"{type(exc).__name__}: {exc}")
