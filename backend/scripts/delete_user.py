"""Inspect and safely delete a specific non-admin Skillora user account.

SAFETY GUARANTEES:
- Runs in READ-ONLY dry-run mode by default (shows matching users & exact record counts).
- NEVER deletes administrators.
- NEVER guesses when multiple accounts match.
- Requires explicit `--confirm-email <exact_email>` AND `--execute` to delete.
- Preserves financial/audit rows (`transactions`, `payment_receipts`, `subscription_history`)
  by default unless you explicitly choose otherwise; deletes auth sessions, profile,
  settings, AI chats, resumes, summaries, interviews, activity sessions, notifications,
  and physical uploaded files belonging to that user.

Examples (run from backend/ directory):
    python scripts/delete_user.py --query rohith
    python scripts/delete_user.py --email exact@example.com --confirm-email exact@example.com --execute
"""

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, or_

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.entities import (
    AIUsageRecord,
    AuthSession,
    ChatConversation,
    ChatMessage,
    ContactEnquiry,
    EmailVerificationToken,
    FeatureRequest,
    InterviewQA,
    InterviewReport,
    InterviewSession,
    LoginAttempt,
    PasswordResetToken,
    PaymentReceipt,
    ResumeAnalysis,
    Role,
    SubscriptionHistory,
    SupportRequest,
    TextSummaryRecord,
    Transaction,
    UploadedFile,
    User,
    UserActivitySession,
    UserNotification,
    UserProfile,
    UserSettings,
    UserSubscription,
)
from app.services.file_service import delete_stored_file


def _collect_counts(db, user: User) -> dict:
    uid = user.id
    email = user.email.lower()
    return {
        "user_profiles": db.query(func.count(UserProfile.id)).filter(UserProfile.user_id == uid).scalar() or 0,
        "user_settings": db.query(func.count(UserSettings.id)).filter(UserSettings.user_id == uid).scalar() or 0,
        "auth_sessions": db.query(func.count(AuthSession.id)).filter(AuthSession.user_id == uid).scalar() or 0,
        "password_reset_tokens": db.query(func.count(PasswordResetToken.id)).filter(PasswordResetToken.user_id == uid).scalar() or 0,
        "email_verification_tokens": db.query(func.count(EmailVerificationToken.id)).filter(EmailVerificationToken.user_id == uid).scalar() or 0,
        "user_subscriptions": db.query(func.count(UserSubscription.id)).filter(UserSubscription.user_id == uid).scalar() or 0,
        "subscription_history": db.query(func.count(SubscriptionHistory.id)).filter(SubscriptionHistory.user_id == uid).scalar() or 0,
        "transactions": db.query(func.count(Transaction.id)).filter(Transaction.user_id == uid).scalar() or 0,
        "payment_receipts": db.query(func.count(PaymentReceipt.id)).filter(PaymentReceipt.user_id == uid).scalar() or 0,
        "ai_usage_records": db.query(func.count(AIUsageRecord.id)).filter(AIUsageRecord.user_id == uid).scalar() or 0,
        "uploaded_files": db.query(func.count(UploadedFile.id)).filter(UploadedFile.user_id == uid).scalar() or 0,
        "chat_conversations": db.query(func.count(ChatConversation.id)).filter(ChatConversation.user_id == uid).scalar() or 0,
        "chat_messages": db.query(func.count(ChatMessage.id)).filter(ChatMessage.user_id == uid).scalar() or 0,
        "resume_analyses": db.query(func.count(ResumeAnalysis.id)).filter(ResumeAnalysis.user_id == uid).scalar() or 0,
        "text_summary_records": db.query(func.count(TextSummaryRecord.id)).filter(TextSummaryRecord.user_id == uid).scalar() or 0,
        "interview_sessions": db.query(func.count(InterviewSession.id)).filter(InterviewSession.user_id == uid).scalar() or 0,
        "interview_qa": db.query(func.count(InterviewQA.id)).filter(InterviewQA.user_id == uid).scalar() or 0,
        "interview_reports": db.query(func.count(InterviewReport.id)).filter(InterviewReport.user_id == uid).scalar() or 0,
        "user_activity_sessions": db.query(func.count(UserActivitySession.id)).filter(UserActivitySession.user_id == uid).scalar() or 0,
        "user_notifications": db.query(func.count(UserNotification.id)).filter(UserNotification.user_id == uid).scalar() or 0,
        "feature_requests": db.query(func.count(FeatureRequest.id)).filter(FeatureRequest.user_id == uid).scalar() or 0,
        "support_requests_by_user_id": db.query(func.count(SupportRequest.id)).filter(SupportRequest.user_id == uid).scalar() or 0,
        "support_requests_by_email": db.query(func.count(SupportRequest.id)).filter(func.lower(SupportRequest.email) == email).scalar() or 0,
        "contact_enquiries_by_user_id": db.query(func.count(ContactEnquiry.id)).filter(ContactEnquiry.user_id == uid).scalar() or 0,
        "contact_enquiries_by_email": db.query(func.count(ContactEnquiry.id)).filter(func.lower(ContactEnquiry.email) == email).scalar() or 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect or safely delete a specific non-admin Skillora user.")
    parser.add_argument("--query", help="Name or email substring to search (read-only unless --execute).")
    parser.add_argument("--email", help="Exact email address of the target user.")
    parser.add_argument("--confirm-email", help="Must exactly match the target user's email when --execute is set.")
    parser.add_argument("--execute", action="store_true", help="Actually perform deletion (default is dry-run).")
    parser.add_argument(
        "--hard-delete",
        action="store_true",
        help="Hard-delete the user row & cascaded records (including transactions). Without this flag, user is anonymized & soft-deleted to preserve financial/audit records.",
    )
    args = parser.parse_args()

    if not args.query and not args.email:
        parser.error("Provide --query or --email.")

    db_url = settings.normalized_database_url
    engine_kind = "postgresql" if db_url.startswith("postgresql") else "sqlite"
    print(f"Database Engine: {engine_kind}")

    db = SessionLocal()
    try:
        q = db.query(User, Role.name).join(Role, Role.id == User.role_id)
        if args.email:
            q = q.filter(func.lower(User.email) == args.email.strip().lower())
        else:
            like = f"%{args.query.strip()}%"
            q = q.filter(or_(User.full_name.ilike(like), User.email.ilike(like)))
        matches = q.order_by(User.id.asc()).all()

        if not matches:
            print("No matching users found.")
            return 0

        print(f"Found {len(matches)} matching user(s):")
        for user, role_name in matches:
            print(f"\n  - ID={user.id} | public_id={user.public_id} | name={user.full_name!r} | email={user.email} | role={role_name} | status={user.status} | is_deleted={user.is_deleted}")
            counts = _collect_counts(db, user)
            for k, v in counts.items():
                if v:
                    print(f"      {k}: {v}")

        if not args.execute:
            print("\nDRY-RUN ONLY: No records were modified or deleted.")
            return 0

        if len(matches) != 1:
            print("ERROR: Refusing to delete because multiple users matched. Specify exact --email.", file=sys.stderr)
            return 2

        target, role_name = matches[0]
        if role_name == "admin":
            print("ERROR: Refusing to delete an administrator account.", file=sys.stderr)
            return 3
        if not args.confirm_email or args.confirm_email.strip().lower() != target.email.lower():
            print("ERROR: --confirm-email must exactly match the target user's email.", file=sys.stderr)
            return 4

        # Clean up physical uploaded files first (best effort)
        uploads = db.query(UploadedFile).filter(UploadedFile.user_id == target.id).all()
        for uf in uploads:
            delete_stored_file(uf)

        before_total_users = db.query(func.count(User.id)).scalar() or 0
        other_tx_before = db.query(func.count(Transaction.id)).filter(Transaction.user_id != target.id).scalar() or 0

        from app.core.security import utc_now

        if args.hard_delete:
            # Unlink enquiries/support requests cleanly (FK ON DELETE SET NULL also handles this)
            db.query(ContactEnquiry).filter(ContactEnquiry.user_id == target.id).update({"user_id": None})
            db.query(SupportRequest).filter(SupportRequest.user_id == target.id).update({"user_id": None})
            db.query(LoginAttempt).filter(LoginAttempt.identifier == target.email.lower()).delete(synchronize_session=False)
            db.delete(target)
            db.commit()
            print(f"\nHARD-DELETED user id={target.id} ({target.email}) and removed {len(uploads)} uploaded file(s).")
        else:
            # Default safe removal: wipe personal/auth/AI data, anonymize user row to keep financial/audit integrity
            for model in (
                AuthSession,
                PasswordResetToken,
                EmailVerificationToken,
                ChatMessage,
                ChatConversation,
                ResumeAnalysis,
                TextSummaryRecord,
                InterviewQA,
                InterviewReport,
                InterviewSession,
                UploadedFile,
                UserActivitySession,
                UserNotification,
                FeatureRequest,
                UserProfile,
                UserSettings,
                AIUsageRecord,
            ):
                db.query(model).filter(model.user_id == target.id).delete(synchronize_session=False)
            db.query(LoginAttempt).filter(LoginAttempt.identifier == target.email.lower()).delete(synchronize_session=False)
            db.query(ContactEnquiry).filter(ContactEnquiry.user_id == target.id).update({"user_id": None})
            db.query(SupportRequest).filter(SupportRequest.user_id == target.id).update({"user_id": None})

            target.full_name = "Deleted User"
            target.email = f"deleted-{target.id}-{target.public_id.lower()}@deleted.local"
            target.password_hash = None
            target.google_sub = None
            target.status = "deleted"
            target.is_deleted = True
            target.deleted_at = utc_now()
            db.commit()
            print(f"\nSAFELY REMOVED & ANONYMIZED user id={target.id}; personal/AI/session data and {len(uploads)} file(s) removed; financial audit rows preserved.")

        other_tx_after = db.query(func.count(Transaction.id)).filter(Transaction.user_id != target.id).scalar() or 0
        print(f"Verification: total_users_before={before_total_users}, unrelated_transactions_before={other_tx_before}, unrelated_transactions_after={other_tx_after}")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
