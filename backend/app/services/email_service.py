import html as html_lib
import logging
import smtplib
import ssl
from email.message import EmailMessage
from typing import Dict, Optional, Tuple

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"
RESEND_DOMAINS_URL = "https://api.resend.com/domains"


def _format_from_address(raw_email: str) -> str:
    clean = (raw_email or "").strip()
    if "<" in clean and ">" in clean:
        return clean
    name = (settings.EMAIL_FROM_NAME or "Skillora").strip()
    return f"{name} <{clean}>" if clean else name


def _mask_email(addr: str) -> str:
    clean = (addr or "").strip()
    if "@" not in clean:
        return "***"
    local, domain = clean.split("@", 1)
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}***@{domain}"


def is_resend_configured() -> bool:
    return bool((settings.RESEND_API_KEY or "").strip())


def is_smtp_configured() -> bool:
    return bool((settings.SMTP_SENDER_EMAIL or "").strip() and (settings.SMTP_APP_PASSWORD or "").strip())


def get_active_email_provider() -> str:
    """Resolve active email transport.
    - 'auto' (default): prefers Resend HTTPS API (port 443, never blocked on Render Free),
      then falls back to SMTP if configured.
    - 'resend': forces Resend HTTPS API.
    - 'smtp': forces SMTP.
    """
    choice = (settings.EMAIL_PROVIDER or "auto").strip().lower()
    if choice == "resend":
        return "resend" if is_resend_configured() else "none"
    if choice == "smtp":
        return "smtp" if is_smtp_configured() else "none"
    if is_resend_configured():
        return "resend"
    if is_smtp_configured():
        return "smtp"
    return "none"


def is_email_configured() -> bool:
    return get_active_email_provider() != "none"


def _resend_from_address() -> str:
    configured = (settings.RESEND_FROM_EMAIL or "").strip()
    if configured:
        return _format_from_address(configured)
    return _format_from_address("onboarding@resend.dev")


def _reply_to_address() -> Optional[str]:
    val = (settings.EMAIL_REPLY_TO or settings.SMTP_SENDER_EMAIL or "").strip()
    return val or None


def get_email_config_status() -> Dict:
    choice = (settings.EMAIL_PROVIDER or "auto").strip().lower()
    active = get_active_email_provider()
    missing = []
    warnings = []

    if choice == "resend" and not is_resend_configured():
        missing.append("RESEND_API_KEY")
    elif choice == "smtp":
        if not (settings.SMTP_SENDER_EMAIL or "").strip():
            missing.append("SMTP_SENDER_EMAIL")
        if not (settings.SMTP_APP_PASSWORD or "").strip():
            missing.append("SMTP_APP_PASSWORD")
    elif active == "none":
        missing.extend(["RESEND_API_KEY"])

    if active == "resend" and not (settings.RESEND_FROM_EMAIL or "").strip():
        warnings.append(
            "RESEND_FROM_EMAIL is not set; using onboarding@resend.dev (Resend sandbox only delivers to your Resend account email until you verify a domain)."
        )
    if active == "smtp" and settings.APP_ENV == "production":
        warnings.append(
            "Using SMTP in production. Render Free blocks outbound SMTP ports 25/465/587; switch to Resend HTTPS API (RESEND_API_KEY) on free hosting."
        )

    from_addr = (
        _resend_from_address()
        if active == "resend"
        else (_format_from_address(settings.SMTP_SENDER_EMAIL) if active == "smtp" else "")
    )
    return {
        "provider_setting": choice,
        "provider": active,
        "configured": active != "none",
        "resend_configured": is_resend_configured(),
        "smtp_configured": is_smtp_configured(),
        "from_address": from_addr,
        "reply_to": _reply_to_address(),
        "missing": missing,
        "warnings": warnings,
    }


def _explain_smtp_error(exc: Exception) -> str:
    msg = str(exc)
    errno = getattr(exc, "errno", None)
    if errno == 101 or "Network is unreachable" in msg or "timed out" in msg.lower():
        return (
            f"Outbound SMTP connection to {settings.SMTP_HOST}:{settings.SMTP_PORT} failed ({msg}). "
            "Render Free blocks outbound SMTP ports 25, 465, and 587. "
            "Configure RESEND_API_KEY (HTTPS port 443) for reliable delivery on Render."
        )
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return (
            f"SMTP authentication failed for {settings.SMTP_SENDER_EMAIL}. "
            "Verify your 16-character Gmail App Password."
        )
    return f"SMTP error: {msg}"


def _send_via_resend(to_email: str, subject: str, html_body: str, text_body: str = "") -> Tuple[bool, str]:
    api_key = (settings.RESEND_API_KEY or "").strip()
    if not api_key:
        return False, "RESEND_API_KEY is not configured on the server."

    from_addr = _resend_from_address()
    payload: Dict = {
        "from": from_addr,
        "to": [to_email.strip()],
        "subject": subject,
        "html": html_body,
        "text": text_body or "Please view this message in an HTML-compatible email client.",
    }
    reply_to = _reply_to_address()
    if reply_to:
        payload["reply_to"] = reply_to

    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                RESEND_API_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
    except httpx.TimeoutException:
        logger.error("Resend API request timed out while sending '%s' to %s", subject, _mask_email(to_email))
        return False, "Resend API timed out while attempting email delivery."
    except httpx.RequestError as exc:
        logger.error("Resend network error while sending '%s' to %s: %s", subject, _mask_email(to_email), exc)
        return False, f"Unable to reach Resend HTTPS API: {exc}"

    if resp.status_code in (200, 201):
        msg_id = ""
        try:
            msg_id = str(resp.json().get("id") or "")
        except Exception:
            msg_id = ""
        logger.info("Resend email delivered to %s (subject='%s', id=%s)", _mask_email(to_email), subject, msg_id or "n/a")
        return True, f"Email accepted by Resend API (id: {msg_id or 'ok'})."

    detail = ""
    try:
        body = resp.json()
        detail = str(body.get("message") or body.get("error") or "")
    except Exception:
        detail = (resp.text or "")[:200]

    logger.error(
        "Resend API rejected email to %s (HTTP %d, subject='%s'): %s",
        _mask_email(to_email),
        resp.status_code,
        subject,
        detail[:200],
    )
    if resp.status_code in (401, 403):
        return False, f"Resend authentication or sender permission failed (HTTP {resp.status_code}): {detail or 'Verify RESEND_API_KEY and sender domain.'}"
    if resp.status_code == 422:
        return False, f"Resend rejected the email payload (HTTP 422): {detail or 'Verify RESEND_FROM_EMAIL domain verification.'}"
    if resp.status_code == 429:
        return False, "Resend API rate limit reached. Please try again shortly."
    return False, f"Resend API error (HTTP {resp.status_code}): {detail or 'Unknown error.'}"


def _send_via_smtp(to_email: str, subject: str, html_body: str, text_body: str = "") -> Tuple[bool, str]:
    if not is_smtp_configured():
        return False, "SMTP_SENDER_EMAIL or SMTP_APP_PASSWORD is not configured on the server."

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = _format_from_address(settings.SMTP_SENDER_EMAIL)
    msg["To"] = to_email.strip()
    reply_to = _reply_to_address()
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.set_content(text_body or "Please view this message in an HTML-compatible email client.")
    msg.add_alternative(html_body, subtype="html")

    try:
        context = ssl.create_default_context()
        if settings.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=15) as server:
                server.login(settings.SMTP_SENDER_EMAIL, settings.SMTP_APP_PASSWORD)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                server.starttls(context=context)
                server.login(settings.SMTP_SENDER_EMAIL, settings.SMTP_APP_PASSWORD)
                server.send_message(msg)
        logger.info("SMTP email delivered to %s (subject='%s')", _mask_email(to_email), subject)
        return True, f"Email delivered via SMTP ({settings.SMTP_HOST}:{settings.SMTP_PORT})."
    except Exception as exc:
        err = _explain_smtp_error(exc)
        logger.error("Failed to send SMTP email to %s (subject='%s'): %s", _mask_email(to_email), subject, err)
        return False, err


def send_email_with_result(to_email: str, subject: str, html_body: str, text_body: str = "") -> Tuple[bool, str, str]:
    """Send email via active provider and return (delivered_ok, provider_name, detail_message).
    Never logs sensitive tokens, links, API keys, or passwords.
    """
    provider = get_active_email_provider()
    if provider == "none":
        msg = (
            "No email provider is configured on the server. "
            "Set RESEND_API_KEY (recommended for Render Free) or SMTP_SENDER_EMAIL + SMTP_APP_PASSWORD."
        )
        logger.warning("Email skipped (provider=none, to=%s, subject='%s')", _mask_email(to_email), subject)
        return False, "none", msg

    if provider == "resend":
        ok, detail = _send_via_resend(to_email, subject, html_body, text_body)
        return ok, "resend", detail

    ok, detail = _send_via_smtp(to_email, subject, html_body, text_body)
    return ok, "smtp", detail


def send_email(to_email: str, subject: str, html_body: str, text_body: str = "") -> bool:
    """Backwards-compatible helper returning True only when provider confirmed delivery."""
    ok, _provider, _detail = send_email_with_result(to_email, subject, html_body, text_body)
    return ok


def verify_email_provider_connection(provider_override: Optional[str] = None) -> Dict:
    """Test active email provider (or forced 'resend'/'smtp') without faking success."""
    target = (provider_override or get_active_email_provider()).strip().lower()
    if target == "none":
        status = get_email_config_status()
        return {
            "ok": False,
            "provider": "none",
            "message": (
                "No email provider is configured. Set RESEND_API_KEY (recommended on Render Free) "
                "or SMTP_SENDER_EMAIL + SMTP_APP_PASSWORD."
            ),
            "missing": status["missing"],
        }

    if target == "resend":
        api_key = (settings.RESEND_API_KEY or "").strip()
        if not api_key:
            return {"ok": False, "provider": "resend", "message": "RESEND_API_KEY is missing in server environment variables."}
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(RESEND_DOMAINS_URL, headers={"Authorization": f"Bearer {api_key}"})
        except Exception as exc:
            return {"ok": False, "provider": "resend", "message": f"Unable to reach Resend HTTPS API: {exc}"}

        if resp.status_code == 200:
            domains = []
            try:
                domains = resp.json().get("data") or []
            except Exception:
                domains = []
            verified = [d for d in domains if str(d.get("status", "")).lower() == "verified"]
            from_addr = _resend_from_address()
            note = (
                f" ({len(verified)} verified domain(s))"
                if verified
                else " (no custom verified domains yet — sandbox onboarding@resend.dev only sends to your Resend account email)"
            )
            return {
                "ok": True,
                "provider": "resend",
                "from_address": from_addr,
                "message": f"Resend API key verified over HTTPS{note}. From: {from_addr}.",
            }

        detail = ""
        error_name = ""
        try:
            body = resp.json()
            detail = str(body.get("message") or "")
            error_name = str(body.get("name") or "")
        except Exception:
            detail = (resp.text or "")[:200]

        # Resend "Sending access" restricted API keys cannot list domains — stay honest & prompt Send Test Email
        if resp.status_code == 401 and "restricted" in f"{error_name} {detail}".lower():
            return {
                "ok": True,
                "provider": "resend",
                "from_address": _resend_from_address(),
                "message": (
                    "Resend API key is configured with sending-only permissions (cannot list domains). "
                    f"From: {_resend_from_address()}. Click 'Send Test Email' to verify live delivery."
                ),
            }
        return {
            "ok": False,
            "provider": "resend",
            "message": f"Resend API check failed (HTTP {resp.status_code}): {detail or 'Verify RESEND_API_KEY.'}",
        }

    # SMTP connection test
    if not is_smtp_configured():
        return {
            "ok": False,
            "provider": "smtp",
            "message": "SMTP_SENDER_EMAIL or SMTP_APP_PASSWORD is missing in server environment variables.",
        }
    try:
        context = ssl.create_default_context()
        if settings.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=15) as server:
                server.login(settings.SMTP_SENDER_EMAIL, settings.SMTP_APP_PASSWORD)
        else:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                server.starttls(context=context)
                server.login(settings.SMTP_SENDER_EMAIL, settings.SMTP_APP_PASSWORD)
        return {
            "ok": True,
            "provider": "smtp",
            "from_address": _format_from_address(settings.SMTP_SENDER_EMAIL),
            "message": f"Gmail SMTP login succeeded for {settings.SMTP_SENDER_EMAIL} ({settings.SMTP_HOST}:{settings.SMTP_PORT}).",
        }
    except Exception as exc:
        return {
            "ok": False,
            "provider": "smtp",
            "message": _explain_smtp_error(exc),
        }


def _wrap_html(title: str, body_html: str) -> str:
    safe_title = html_lib.escape(title)
    safe_support = html_lib.escape(_reply_to_address() or settings.SMTP_SENDER_EMAIL or "support")
    return f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>{safe_title}</title>
    </head>
    <body style="margin:0;padding:16px;background:#0b1120;font-family:Inter,Arial,sans-serif;color:#e2e8f0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
      <div style="max-width:560px;margin:0 auto;background:#111a2e;border:1px solid #243252;border-radius:16px;padding:28px 22px;">
        <div style="margin-bottom:20px;">
          <span style="font-size:22px;font-weight:800;color:#5d9bc7;letter-spacing:0.04em;">SKILLORA</span>
          <span style="display:block;font-size:12px;color:#94a3b8;margin-top:2px;">Learn. Improve. Achieve.</span>
        </div>
        <h2 style="margin:0 0 16px;color:#ffffff;font-size:20px;line-height:1.3;">{safe_title}</h2>
        <div style="font-size:15px;line-height:1.6;color:#cbd5e1;">{body_html}</div>
        <hr style="border:none;border-top:1px solid #243252;margin:28px 0 16px;" />
        <p style="margin:0;font-size:12px;color:#94a3b8;">
          Sent by Skillora Platform &bull; Support: {safe_support}
        </p>
      </div>
    </body>
    </html>
    """


def send_test_email(to_email: str, admin_name: str) -> Tuple[bool, str, str]:
    safe_name = html_lib.escape(admin_name or "Administrator")
    provider = get_active_email_provider()
    html = _wrap_html(
        "Skillora Test Email",
        f"""
        <p style="margin:0 0 12px;">Hi {safe_name},</p>
        <p style="margin:0 0 12px;">This test email confirms that Skillora email delivery is working properly in production.</p>
        <p style="margin:0;font-size:13px;color:#94a3b8;">Active provider: <strong>{html_lib.escape(provider.upper())}</strong></p>
        """,
    )
    return send_email_with_result(
        to_email,
        "Skillora - Email Delivery Test",
        html,
        f"Hi {admin_name or 'Administrator'},\n\nThis confirms Skillora email delivery is working via {provider.upper()}.\n",
    )


def send_password_reset_email(to_email: str, name: str, reset_link: str) -> bool:
    safe_name = html_lib.escape(name or "there")
    safe_href = html_lib.escape(reset_link, quote=True)
    safe_text_link = html_lib.escape(reset_link)
    html = _wrap_html(
        "Reset your Skillora password",
        f"""
        <p style="margin:0 0 12px;">Hi {safe_name},</p>
        <p style="margin:0 0 16px;">We received a request to reset your Skillora password. Tap the button below on any mobile phone or computer to choose a new password.
        This link expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes and can only be used once.</p>
        <p style="margin:24px 0;">
          <a href="{safe_href}" style="background:linear-gradient(135deg,#1e4d6b,#1f6f68);background-color:#1e4d6b;color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:10px;font-weight:600;font-size:15px;line-height:20px;display:inline-block;">
            Reset Password
          </a>
        </p>
        <p style="margin:0 0 10px;font-size:13px;color:#94a3b8;">If the button does not open, copy and paste this link into your browser:</p>
        <p style="margin:0 0 16px;word-break:break-all;overflow-wrap:anywhere;font-size:13px;">
          <a href="{safe_href}" style="color:#7cc0eb;text-decoration:underline;">{safe_text_link}</a>
        </p>
        <p style="margin:0;font-size:13px;color:#94a3b8;">If you did not request a password reset, you can safely ignore this email.</p>
        """,
    )
    return send_email(
        to_email,
        "Skillora - Reset Your Password",
        html,
        f"Hi {name or 'there'},\n\nReset your Skillora password by opening this link on any mobile or laptop (expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes):\n{reset_link}\n\nIf you did not request this, you can safely ignore this email.\n",
    )


def send_password_changed_email(to_email: str, name: str) -> bool:
    safe_name = html_lib.escape(name or "there")
    html = _wrap_html(
        "Your password was changed",
        f"""
        <p>Hi {safe_name},</p>
        <p>Your Skillora account password was just updated. If this was you, no further action is needed.</p>
        <p>If you did not make this change, please reset your password immediately and contact support.</p>
        """,
    )
    return send_email(
        to_email,
        "Skillora - Password Changed Successfully",
        html,
        f"Hi {name or 'there'}, your Skillora account password was changed.",
    )


def send_email_verification_link(to_email: str, name: str, verify_link: str) -> bool:
    safe_name = html_lib.escape(name or "there")
    safe_email = html_lib.escape(to_email)
    safe_href = html_lib.escape(verify_link, quote=True)
    safe_text_link = html_lib.escape(verify_link)
    html = _wrap_html(
        "Verify your new email address",
        f"""
        <p>Hi {safe_name},</p>
        <p>You requested to change your Skillora account email to <strong>{safe_email}</strong>.
        Please confirm this address within {settings.EMAIL_VERIFY_EXPIRE_MINUTES} minutes:</p>
        <p style="margin:24px 0;">
          <a href="{safe_href}" style="background:linear-gradient(135deg,#1e4d6b,#1f6f68);background-color:#1e4d6b;color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:10px;font-weight:600;font-size:15px;line-height:20px;display:inline-block;">
            Verify Email Address
          </a>
        </p>
        <p style="word-break:break-all;overflow-wrap:anywhere;font-size:13px;">
          <a href="{safe_href}" style="color:#7cc0eb;text-decoration:underline;">{safe_text_link}</a>
        </p>
        """,
    )
    return send_email(
        to_email,
        "Skillora - Verify Your New Email Address",
        html,
        f"Hi {name or 'there'}, verify your new Skillora email here: {verify_link}",
    )


def send_subscription_notification(to_email: str, name: str, plan_name: str, expires_at_str: str) -> bool:
    safe_name = html_lib.escape(name or "there")
    safe_plan = html_lib.escape(plan_name)
    safe_exp = html_lib.escape(expires_at_str)
    html = _wrap_html(
        f"Subscription Activated: {plan_name}",
        f"""
        <p>Hi {safe_name},</p>
        <p>Your simulated Skillora <strong>{safe_plan}</strong> subscription is now active.</p>
        <p><strong>Valid until:</strong> {safe_exp}</p>
        <p>Enjoy your expanded AI learning limits across Chat, Resume Analyzer, Text Summarizer, and Interview Preparation.</p>
        <p style="font-size:12px;color:#94a3b8;">Note: Payments in Skillora are simulated for demonstration purposes.</p>
        """,
    )
    return send_email(
        to_email,
        f"Skillora - {plan_name} Subscription Activated",
        html,
        f"Hi {name or 'there'}, your simulated {plan_name} subscription is active until {expires_at_str}.",
    )


def send_enquiry_reply_email(
    to_email: str,
    recipient_name: str,
    enquiry_uid: str,
    original_subject: str,
    reply_text: str,
) -> bool:
    safe_name = html_lib.escape(recipient_name)
    safe_subject = html_lib.escape(original_subject)
    safe_reply = html_lib.escape(reply_text).replace("\n", "<br/>")
    html = _wrap_html(
        f"Response to your enquiry ({enquiry_uid})",
        f"""
        <p>Hi {safe_name},</p>
        <p>Thank you for contacting Skillora regarding <strong>{safe_subject}</strong>. Here is our response:</p>
        <div style="margin:18px 0;padding:14px 16px;background:rgba(124,58,237,0.08);border-left:3px solid #7c3aed;border-radius:8px;color:#e2e8f0;">
          {safe_reply}
        </div>
        <p style="font-size:12px;color:#94a3b8;">Reference ID: {enquiry_uid}</p>
        """,
    )
    return send_email(
        to_email,
        f"Re: {original_subject} [{enquiry_uid}]",
        html,
        f"Hi {recipient_name},\n\nResponse to your enquiry ({enquiry_uid}) - {original_subject}:\n\n{reply_text}\n",
    )
