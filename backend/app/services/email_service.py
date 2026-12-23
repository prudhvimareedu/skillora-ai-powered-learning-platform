import html as html_lib
import logging
from typing import Dict, Optional, Tuple

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"
RESEND_DOMAINS_URL = "https://api.resend.com/domains"
DEFAULT_RESEND_FROM_EMAIL = "onboarding@resend.dev"

SANDBOX_RESTRICTION_MESSAGE = (
    "Resend sandbox restriction: Emails can currently be sent only to your verified Resend account email. "
    "Verify a custom sending domain to enable delivery to other recipients."
)
RESEND_AUTH_ERROR_MESSAGE = "Resend authentication failed. Please check the API key configuration."
RESEND_TEST_SUCCESS_MESSAGE = "Test email sent successfully. Please check your inbox."
RESEND_TEST_GENERIC_ERROR_MESSAGE = (
    "Unable to send the test email. Please check the email service configuration and try again."
)


def _extract_email_address(raw_value: str) -> str:
    clean = (raw_value or "").strip()
    if "<" in clean and ">" in clean:
        start = clean.rfind("<") + 1
        end = clean.rfind(">")
        if end > start:
            return clean[start:end].strip()
    return clean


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


def is_email_configured() -> bool:
    return is_resend_configured()


def get_active_email_provider() -> str:
    """Return active email provider (Resend HTTPS API exclusively)."""
    return "resend" if is_resend_configured() else "none"


def get_sender_email() -> str:
    configured = _extract_email_address(settings.RESEND_FROM_EMAIL)
    return configured or DEFAULT_RESEND_FROM_EMAIL


def get_from_address() -> str:
    configured = (settings.RESEND_FROM_EMAIL or "").strip()
    return _format_from_address(configured or DEFAULT_RESEND_FROM_EMAIL)


def get_sandbox_test_email() -> str:
    return (settings.RESEND_TEST_EMAIL or "prudhvimareedu89@gmail.com").strip().lower()


def is_resend_sandbox_mode() -> bool:
    return get_sender_email().lower().endswith("@resend.dev")


def _reply_to_address() -> Optional[str]:
    val = (settings.EMAIL_REPLY_TO or "").strip()
    return val or None


def get_email_config_status() -> Dict:
    configured = is_resend_configured()
    sandbox_mode = is_resend_sandbox_mode()
    sandbox_recipient = get_sandbox_test_email()
    missing = [] if configured else ["RESEND_API_KEY"]
    warnings = []
    if sandbox_mode:
        warnings.append(
            f"Sandbox mode active ({get_sender_email()}): Resend can currently deliver emails only to {sandbox_recipient} "
            "until a custom sending domain is verified in Resend."
        )
    return {
        "provider": "resend" if configured else "none",
        "transport": "HTTPS (port 443)",
        "configured": configured,
        "resend_configured": configured,
        "sender_email": get_sender_email(),
        "from_address": get_from_address(),
        "reply_to": _reply_to_address(),
        "sandbox_mode": sandbox_mode,
        "sandbox_recipient": sandbox_recipient,
        "missing": missing,
        "warnings": warnings,
    }


def _send_via_resend(to_email: str, subject: str, html_body: str, text_body: str = "") -> Tuple[bool, Optional[int], str]:
    api_key = (settings.RESEND_API_KEY or "").strip()
    if not api_key:
        return False, None, "RESEND_API_KEY is not configured on the server."

    from_addr = get_from_address()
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
        return False, None, RESEND_TEST_GENERIC_ERROR_MESSAGE
    except httpx.RequestError as exc:
        logger.error("Resend HTTPS network error while sending '%s' to %s: %s", subject, _mask_email(to_email), exc)
        return False, None, RESEND_TEST_GENERIC_ERROR_MESSAGE

    if resp.status_code in (200, 201):
        msg_id = ""
        try:
            msg_id = str(resp.json().get("id") or "")
        except Exception:
            msg_id = ""
        logger.info("Resend email delivered to %s (subject='%s', id=%s)", _mask_email(to_email), subject, msg_id or "n/a")
        return True, resp.status_code, f"Email accepted by Resend API (id: {msg_id or 'ok'})."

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
    if resp.status_code == 403 or "only send testing emails" in detail.lower():
        return False, 403, SANDBOX_RESTRICTION_MESSAGE
    if resp.status_code == 401:
        return False, 401, RESEND_AUTH_ERROR_MESSAGE
    if resp.status_code == 422:
        return False, 422, f"Resend rejected the email payload (HTTP 422): {detail or 'Verify sender configuration.'}"
    if resp.status_code == 429:
        return False, 429, "Resend API rate limit reached. Please try again shortly."
    return False, resp.status_code, RESEND_TEST_GENERIC_ERROR_MESSAGE


def send_email_with_result(to_email: str, subject: str, html_body: str, text_body: str = "") -> Tuple[bool, Optional[int], str]:
    """Send email exclusively via Resend HTTPS API.
    Returns (delivered_ok, http_status_code, detail_message).
    Never logs sensitive tokens, reset links, API keys, or unmasked emails.
    """
    if not is_resend_configured():
        logger.warning("Email skipped (Resend not configured, to=%s, subject='%s')", _mask_email(to_email), subject)
        return False, None, "RESEND_API_KEY is not configured on the server."
    return _send_via_resend(to_email, subject, html_body, text_body)


def send_email(to_email: str, subject: str, html_body: str, text_body: str = "") -> bool:
    """Backwards-compatible helper returning True only when Resend confirmed delivery."""
    ok, _status, _detail = send_email_with_result(to_email, subject, html_body, text_body)
    return ok


def verify_email_provider_connection() -> Dict:
    """Verify Resend API configuration over HTTPS (port 443) without faking success."""
    if not is_resend_configured():
        return {
            "ok": False,
            "provider": "none",
            "transport": "HTTPS (port 443)",
            "sender_email": get_sender_email(),
            "from_address": get_from_address(),
            "message": "RESEND_API_KEY is missing in server environment variables.",
            "missing": ["RESEND_API_KEY"],
        }

    api_key = (settings.RESEND_API_KEY or "").strip()
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(RESEND_DOMAINS_URL, headers={"Authorization": f"Bearer {api_key}"})
    except Exception as exc:
        logger.error("Resend HTTPS connection check failed: %s", exc)
        return {
            "ok": False,
            "provider": "resend",
            "transport": "HTTPS (port 443)",
            "sender_email": get_sender_email(),
            "from_address": get_from_address(),
            "message": RESEND_TEST_GENERIC_ERROR_MESSAGE,
        }

    if resp.status_code == 200:
        domains = []
        try:
            domains = resp.json().get("data") or []
        except Exception:
            domains = []
        verified = [d for d in domains if str(d.get("status", "")).lower() == "verified"]
        note = (
            f" ({len(verified)} verified domain(s))"
            if verified
            else f" (sandbox mode — {get_sender_email()} delivers only to {get_sandbox_test_email()} until a custom domain is verified)"
        )
        return {
            "ok": True,
            "provider": "resend",
            "transport": "HTTPS (port 443)",
            "sender_email": get_sender_email(),
            "from_address": get_from_address(),
            "message": f"Resend API key verified over HTTPS{note}.",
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
            "transport": "HTTPS (port 443)",
            "sender_email": get_sender_email(),
            "from_address": get_from_address(),
            "message": (
                "Resend API key is configured with sending-only permissions over HTTPS. "
                f"Sender: {get_sender_email()}. Click 'Send Test Email' to verify delivery to {get_sandbox_test_email()}."
            ),
        }
    if resp.status_code == 401:
        return {
            "ok": False,
            "provider": "resend",
            "transport": "HTTPS (port 443)",
            "sender_email": get_sender_email(),
            "from_address": get_from_address(),
            "message": RESEND_AUTH_ERROR_MESSAGE,
        }
    if resp.status_code == 403:
        return {
            "ok": False,
            "provider": "resend",
            "transport": "HTTPS (port 443)",
            "sender_email": get_sender_email(),
            "from_address": get_from_address(),
            "message": SANDBOX_RESTRICTION_MESSAGE,
        }
    return {
        "ok": False,
        "provider": "resend",
        "transport": "HTTPS (port 443)",
        "sender_email": get_sender_email(),
        "from_address": get_from_address(),
        "message": RESEND_TEST_GENERIC_ERROR_MESSAGE,
    }


def _wrap_html(title: str, body_html: str) -> str:
    safe_title = html_lib.escape(title)
    safe_support = html_lib.escape(_reply_to_address() or get_sandbox_test_email() or "support")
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


def send_test_email(admin_name: str = "Administrator", to_email: Optional[str] = None) -> Tuple[bool, Optional[int], str, str]:
    """Send a test email via Resend HTTPS API to the configured sandbox account email."""
    recipient = (to_email or get_sandbox_test_email()).strip().lower()
    if not is_resend_configured():
        return False, None, recipient, RESEND_TEST_GENERIC_ERROR_MESSAGE

    safe_name = html_lib.escape(admin_name or "Administrator")
    safe_sender = html_lib.escape(get_sender_email())
    html = _wrap_html(
        "Skillora Test Email",
        f"""
        <p style="margin:0 0 12px;">Hi {safe_name},</p>
        <p style="margin:0 0 12px;">This test email confirms that Skillora email delivery via <strong>Resend API (HTTPS)</strong> is working properly.</p>
        <p style="margin:0;font-size:13px;color:#94a3b8;">Sender: <strong>{safe_sender}</strong></p>
        """,
    )
    ok, status_code, _detail = send_email_with_result(
        recipient,
        "Skillora - Email Delivery Test",
        html,
        f"Hi {admin_name or 'Administrator'},\n\nThis confirms Skillora email delivery is working via Resend API (HTTPS).\nSender: {get_sender_email()}\n",
    )
    if ok:
        return True, status_code, recipient, RESEND_TEST_SUCCESS_MESSAGE
    if status_code == 403:
        return False, 403, recipient, SANDBOX_RESTRICTION_MESSAGE
    if status_code == 401:
        return False, 401, recipient, RESEND_AUTH_ERROR_MESSAGE
    return False, status_code, recipient, RESEND_TEST_GENERIC_ERROR_MESSAGE


def _build_password_reset_messages(name: str, reset_link: str) -> Tuple[str, str]:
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
    text = (
        f"Hi {name or 'there'},\n\nReset your Skillora password by opening this link on any mobile or laptop "
        f"(expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes):\n{reset_link}\n\n"
        "If you did not request this, you can safely ignore this email.\n"
    )
    return html, text


def send_password_reset_email_with_result(to_email: str, name: str, reset_link: str) -> Tuple[bool, Optional[int], str]:
    html, text = _build_password_reset_messages(name, reset_link)
    return send_email_with_result(to_email, "Skillora - Reset Your Password", html, text)


def send_password_reset_email(to_email: str, name: str, reset_link: str) -> bool:
    html, text = _build_password_reset_messages(name, reset_link)
    return send_email(to_email, "Skillora - Reset Your Password", html, text)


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


def _build_email_verification_messages(to_email: str, name: str, verify_link: str) -> Tuple[str, str]:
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
    text = f"Hi {name or 'there'}, verify your new Skillora email here: {verify_link}"
    return html, text


def send_email_verification_link_with_result(to_email: str, name: str, verify_link: str) -> Tuple[bool, Optional[int], str]:
    html, text = _build_email_verification_messages(to_email, name, verify_link)
    return send_email_with_result(to_email, "Skillora - Verify Your New Email Address", html, text)


def send_email_verification_link(to_email: str, name: str, verify_link: str) -> bool:
    html, text = _build_email_verification_messages(to_email, name, verify_link)
    return send_email(to_email, "Skillora - Verify Your New Email Address", html, text)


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


def _build_enquiry_reply_messages(
    recipient_name: str,
    enquiry_uid: str,
    original_subject: str,
    reply_text: str,
) -> Tuple[str, str]:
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
        <p style="font-size:12px;color:#94a3b8;">Reference ID: {html_lib.escape(enquiry_uid)}</p>
        """,
    )
    text = f"Hi {recipient_name},\n\nResponse to your enquiry ({enquiry_uid}) - {original_subject}:\n\n{reply_text}\n"
    return html, text


def send_enquiry_reply_email_with_result(
    to_email: str,
    recipient_name: str,
    enquiry_uid: str,
    original_subject: str,
    reply_text: str,
) -> Tuple[bool, Optional[int], str]:
    html, text = _build_enquiry_reply_messages(recipient_name, enquiry_uid, original_subject, reply_text)
    return send_email_with_result(to_email, f"Re: {original_subject} [{enquiry_uid}]", html, text)


def send_enquiry_reply_email(
    to_email: str,
    recipient_name: str,
    enquiry_uid: str,
    original_subject: str,
    reply_text: str,
) -> bool:
    html, text = _build_enquiry_reply_messages(recipient_name, enquiry_uid, original_subject, reply_text)
    return send_email(to_email, f"Re: {original_subject} [{enquiry_uid}]", html, text)
