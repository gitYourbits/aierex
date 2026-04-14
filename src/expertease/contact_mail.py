"""SMTP delivery for the public landing contact form."""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from typing import NamedTuple

logger = logging.getLogger(__name__)

DEFAULT_CONTACT_TO = "hello@aierex.com"

CONTACT_MAIL_FAILURE_MESSAGE = (
    "Sorry, the mail message couldn't be sent right now, please email us on hello@aierex.com instead, that always works"
)

CONTACT_MAIL_SUCCESS_MESSAGE = "Thanks! We'll get back to you soon."


class ContactMailResult(NamedTuple):
    ok: bool
    message: str


def _smtp_settings() -> dict[str, str | int | bool]:
    host = (os.getenv("EXPERTEASE_SMTP_HOST") or "").strip()
    port_raw = (os.getenv("EXPERTEASE_SMTP_PORT") or "587").strip()
    try:
        port = int(port_raw)
    except ValueError:
        port = 587
    user = (os.getenv("EXPERTEASE_SMTP_USER") or "").strip()
    password = (os.getenv("EXPERTEASE_SMTP_PASSWORD") or "").strip()
    from_addr = (os.getenv("EXPERTEASE_SMTP_FROM") or "").strip() or user
    to_addr = (os.getenv("EXPERTEASE_CONTACT_TO") or "").strip() or DEFAULT_CONTACT_TO
    use_tls = (os.getenv("EXPERTEASE_SMTP_USE_TLS", "true").lower() in ("1", "true", "yes", "on"))
    use_ssl = (os.getenv("EXPERTEASE_SMTP_USE_SSL", "false").lower() in ("1", "true", "yes", "on"))
    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "from_addr": from_addr,
        "to_addr": to_addr,
        "use_tls": use_tls,
        "use_ssl": use_ssl,
    }


def send_contact_submission(*, name: str, email: str, subject: str, content: str) -> ContactMailResult:
    """Send one plain-text message to the configured inbox. Returns ok/message (never raises)."""
    s = _smtp_settings()
    if not s["host"] or not s["user"] or not s["password"] or not s["from_addr"]:
        logger.warning("Contact mail skipped: EXPERTEASE_SMTP_HOST / USER / PASSWORD / FROM not fully configured")
        return ContactMailResult(False, CONTACT_MAIL_FAILURE_MESSAGE)

    # One-line pieces for headers (avoid header injection)
    safe_name = " ".join(name.replace("\r", " ").split())
    safe_subject = " ".join(subject.replace("\r", " ").replace("\n", " ").split())

    body = (
        f"Name: {name}\n"
        f"Reply email: {email}\n"
        f"Subject: {subject}\n"
        f"\n{content}\n"
    )

    msg = EmailMessage()
    msg["Subject"] = f"[Contact] {safe_subject}"[:998]
    msg["From"] = str(s["from_addr"])
    msg["To"] = str(s["to_addr"])
    msg["Reply-To"] = f"{safe_name} <{email}>" if safe_name else email
    msg.set_content(body, charset="utf-8")

    timeout = 25
    try:
        if s["use_ssl"]:
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(
                str(s["host"]),
                int(s["port"]),
                timeout=timeout,
                context=context,
            ) as server:
                server.login(str(s["user"]), str(s["password"]))
                server.send_message(msg)
        else:
            with smtplib.SMTP(str(s["host"]), int(s["port"]), timeout=timeout) as server:
                server.ehlo()
                if bool(s["use_tls"]):
                    context = ssl.create_default_context()
                    server.starttls(context=context)
                    server.ehlo()
                server.login(str(s["user"]), str(s["password"]))
                server.send_message(msg)
    except (OSError, smtplib.SMTPException, ssl.SSLError) as exc:
        logger.exception("Contact mail send failed: %s", exc)
        return ContactMailResult(False, CONTACT_MAIL_FAILURE_MESSAGE)

    return ContactMailResult(True, CONTACT_MAIL_SUCCESS_MESSAGE)
