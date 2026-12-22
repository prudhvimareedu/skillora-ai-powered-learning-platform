import html as html_lib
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
    safe_title = html_lib.escape(title)
    safe_sender = html_lib.escape(settings.SMTP_SENDER_EMAIL)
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
          Sent by Skillora Platform &bull; Support: {safe_sender}
        </p>
      </div>
    </body>
    </html>
    """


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
