import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


def is_smtp_configured() -> bool:
    return bool(settings.SMTP_SENDER_EMAIL and settings.SMTP_APP_PASSWORD)


def send_email(to_email: str, subject: str, html_body: str, text_body: str = "") -> bool:
    """Send an email via Gmail SMTP using an App Password.
    Returns True if delivered, False if SMTP is not configured or delivery failed.
    """
    if not is_smtp_configured():
        logger.warning("SMTP not configured; skipping email to %s with subject '%s'", to_email, subject)
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"Skillora <{settings.SMTP_SENDER_EMAIL}>"
    msg["To"] = to_email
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
        return True
    except Exception as exc:
        logger.error("Failed to send email to %s: %s", to_email, exc)
        return False


def _wrap_html(title: str, body_html: str) -> str:
    return f"""
    <!DOCTYPE html>
    <html>
    <body style="margin:0;padding:24px;background:#0b1120;font-family:Inter,Arial,sans-serif;color:#e2e8f0;">
      <div style="max-width:560px;margin:0 auto;background:#111a2e;border:1px solid #243252;border-radius:16px;padding:32px;">
        <div style="margin-bottom:20px;">
          <span style="font-size:22px;font-weight:800;background:linear-gradient(90deg,#8b5cf6,#3b82f6);-webkit-background-clip:text;color:#818cf8;">SKILLORA</span>
          <span style="display:block;font-size:12px;color:#94a3b8;margin-top:2px;">Learn. Improve. Achieve.</span>
        </div>
        <h2 style="margin:0 0 16px;color:#ffffff;font-size:20px;">{title}</h2>
        <div style="font-size:14px;line-height:1.6;color:#cbd5e1;">{body_html}</div>
        <hr style="border:none;border-top:1px solid #243252;margin:28px 0 16px;" />
        <p style="margin:0;font-size:12px;color:#64748b;">
          Sent by Skillora Platform &bull; Support: {settings.SMTP_SENDER_EMAIL}
        </p>
      </div>
    </body>
    </html>
    """


def send_password_reset_email(to_email: str, name: str, reset_link: str) -> bool:
    html = _wrap_html(
        "Reset your Skillora password",
        f"""
        <p>Hi {name},</p>
        <p>We received a request to reset your Skillora password. Click the button below to choose a new password.
        This link expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes and can only be used once.</p>
        <p style="margin:24px 0;">
          <a href="{reset_link}" style="background:linear-gradient(90deg,#7c3aed,#2563eb);color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:600;display:inline-block;">
            Reset Password
          </a>
        </p>
        <p>If you did not request a password reset, you can safely ignore this email.</p>
        <p style="word-break:break-all;font-size:12px;color:#94a3b8;">{reset_link}</p>
        """,
    )
    return send_email(
        to_email,
        "Skillora - Reset Your Password",
        html,
        f"Hi {name},\n\nReset your Skillora password using this link (expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes):\n{reset_link}\n",
    )


def send_password_changed_email(to_email: str, name: str) -> bool:
    html = _wrap_html(
        "Your password was changed",
        f"""
        <p>Hi {name},</p>
        <p>Your Skillora account password was just updated. If this was you, no further action is needed.</p>
        <p>If you did not make this change, please reset your password immediately and contact support.</p>
        """,
    )
    return send_email(
        to_email,
        "Skillora - Password Changed Successfully",
        html,
        f"Hi {name}, your Skillora account password was changed.",
    )


def send_email_verification_link(to_email: str, name: str, verify_link: str) -> bool:
    html = _wrap_html(
        "Verify your new email address",
        f"""
        <p>Hi {name},</p>
        <p>You requested to change your Skillora account email to <strong>{to_email}</strong>.
        Please confirm this address within {settings.EMAIL_VERIFY_EXPIRE_MINUTES} minutes:</p>
        <p style="margin:24px 0;">
          <a href="{verify_link}" style="background:linear-gradient(90deg,#7c3aed,#2563eb);color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:600;display:inline-block;">
            Verify Email Address
          </a>
        </p>
        <p style="word-break:break-all;font-size:12px;color:#94a3b8;">{verify_link}</p>
        """,
    )
    return send_email(
        to_email,
        "Skillora - Verify Your New Email Address",
        html,
        f"Hi {name}, verify your new Skillora email here: {verify_link}",
    )


def send_subscription_notification(to_email: str, name: str, plan_name: str, expires_at_str: str) -> bool:
    html = _wrap_html(
        f"Subscription Activated: {plan_name}",
        f"""
        <p>Hi {name},</p>
        <p>Your simulated Skillora <strong>{plan_name}</strong> subscription is now active.</p>
        <p><strong>Valid until:</strong> {expires_at_str}</p>
        <p>Enjoy your expanded AI learning limits across Chat, Resume Analyzer, Text Summarizer, and Interview Preparation.</p>
        <p style="font-size:12px;color:#94a3b8;">Note: Payments in Skillora are simulated for demonstration purposes.</p>
        """,
    )
    return send_email(
        to_email,
        f"Skillora - {plan_name} Subscription Activated",
        html,
        f"Hi {name}, your simulated {plan_name} subscription is active until {expires_at_str}.",
    )


def send_enquiry_reply_email(
    to_email: str,
    recipient_name: str,
    enquiry_uid: str,
    original_subject: str,
    reply_text: str,
) -> bool:
    import html as html_lib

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
