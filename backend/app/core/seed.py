import json
import secrets
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.entities import (
    ContactEnquiry,
    PlatformSettings,
    Role,
    SubscriptionPlan,
    SupportRequest,
    User,
    UserProfile,
    UserSettings,
)

DEFAULT_PLANS = [
    {
        "code": "free",
        "name": "Free",
        "description": "Essential AI learning tools to get started with Skillora.",
        "price_inr": 0.0,
        "duration_days": 30,
        "chat_daily_limit": 5,
        "resume_monthly_limit": 1,
        "summarizer_daily_limit": 3,
        "interview_daily_limit": 1,
        "features": [
            "AI Chat: 5 requests/day",
            "Resume Analyzer: 1/month",
            "Text Summarizer: 3/day",
            "Interview Preparation: 1 session/day",
            "Basic feedback",
        ],
        "is_recommended": False,
        "sort_order": 1,
    },
    {
        "code": "starter",
        "name": "Starter",
        "description": "Boost your daily practice with higher limits across core tools.",
        "price_inr": 9.0,
        "duration_days": 30,
        "chat_daily_limit": 10,
        "resume_monthly_limit": 2,
        "summarizer_daily_limit": 5,
        "interview_daily_limit": 1,
        "features": [
            "AI Chat: 10 requests/day",
            "Resume Analyzer: 2/month",
            "Text Summarizer: 5/day",
            "Interview Preparation: 1 session/day",
            "Basic resume feedback",
        ],
        "is_recommended": False,
        "sort_order": 2,
    },
    {
        "code": "pro",
        "name": "Pro",
        "description": "Our most popular plan for active students and job seekers.",
        "price_inr": 19.0,
        "duration_days": 30,
        "chat_daily_limit": 25,
        "resume_monthly_limit": 5,
        "summarizer_daily_limit": 15,
        "interview_daily_limit": 2,
        "features": [
            "AI Chat: 25 requests/day",
            "Resume Analyzer: 5/month",
            "Text Summarizer: 15/day",
            "Interview Preparation: 2 sessions/day",
            "Detailed resume feedback",
            "Interview performance reports",
            "Usage history",
        ],
        "is_recommended": True,
        "sort_order": 3,
    },
    {
        "code": "premium",
        "name": "Premium",
        "description": "Maximum daily power for intensive career and interview preparation.",
        "price_inr": 39.0,
        "duration_days": 30,
        "chat_daily_limit": 50,
        "resume_monthly_limit": 10,
        "summarizer_daily_limit": 30,
        "interview_daily_limit": 3,
        "features": [
            "AI Chat: 50 requests/day",
            "Resume Analyzer: 10/month",
            "Text Summarizer: 30/day",
            "Interview Preparation: 3 sessions/day",
            "Advanced resume feedback",
            "Detailed interview reports",
            "Usage history",
            "Priority access",
        ],
        "is_recommended": False,
        "sort_order": 4,
    },
]


def seed_database(db: Session) -> None:
    """Seed required system records only (roles, plans, platform settings, optional bootstrap admin).
    Never seeds fake/dummy user records in production.
    """
    # 1. Roles
    for role_name, desc in [
        ("user", "Standard Skillora learner account"),
        ("admin", "Authorized Skillora platform administrator"),
    ]:
        if not db.query(Role).filter(Role.name == role_name).first():
            db.add(Role(name=role_name, description=desc))
    db.flush()

    # 2. Subscription Plans
    for p in DEFAULT_PLANS:
        existing = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == p["code"]).first()
        if not existing:
            db.add(
                SubscriptionPlan(
                    code=p["code"],
                    name=p["name"],
                    description=p["description"],
                    price_inr=p["price_inr"],
                    duration_days=p["duration_days"],
                    chat_daily_limit=p["chat_daily_limit"],
                    resume_monthly_limit=p["resume_monthly_limit"],
                    summarizer_daily_limit=p["summarizer_daily_limit"],
                    interview_daily_limit=p["interview_daily_limit"],
                    features_json=json.dumps(p["features"]),
                    is_recommended=p["is_recommended"],
                    is_active=True,
                    sort_order=p["sort_order"],
                )
            )
    db.flush()

    # 3. Platform Settings singleton
    if not db.query(PlatformSettings).first():
        db.add(
            PlatformSettings(
                site_name="Skillora",
                tagline="Learn. Improve. Achieve.",
                support_email=settings.EMAIL_REPLY_TO or settings.RESEND_TEST_EMAIL or "prudhvimareedu89@gmail.com",
                maintenance_mode=False,
            )
        )
    db.flush()

    # 4. Securely bootstrap initial admin strictly from env vars if configured
    admin_email = settings.ADMIN_BOOTSTRAP_EMAIL.strip().lower()
    admin_password = settings.ADMIN_BOOTSTRAP_PASSWORD
    if admin_email and admin_password:
        existing_admin = db.query(User).filter(User.email == admin_email).first()
        if not existing_admin:
            admin_role = db.query(Role).filter(Role.name == "admin").first()
            admin_user = User(
                public_id=f"ADM-{secrets.token_hex(4).upper()}",
                full_name=settings.ADMIN_BOOTSTRAP_NAME.strip() or "Skillora Admin",
                email=admin_email,
                password_hash=hash_password(admin_password),
                role_id=admin_role.id,
                status="active",
                is_deleted=False,
            )
            db.add(admin_user)
            db.flush()
            db.add(UserProfile(user_id=admin_user.id, onboarding_completed=True, job_title="Platform Administrator"))
            db.add(UserSettings(user_id=admin_user.id, theme="light", language="en"))

    # 5. Idempotently backfill any legacy support_requests (contact/bug/feedback) into contact_enquiries
    cat_map = {
        "contact": "General Enquiry",
        "bug": "Technical Support",
        "feedback": "Feedback and Suggestions",
    }
    legacy_reqs = (
        db.query(SupportRequest)
        .filter(SupportRequest.category.in_(list(cat_map.keys())))
        .all()
    )
    for sr in legacy_reqs:
        exists = (
            db.query(ContactEnquiry)
            .filter(
                ContactEnquiry.email == sr.email,
                ContactEnquiry.subject == sr.subject,
                ContactEnquiry.message == sr.message,
            )
            .first()
        )
        if not exists:
            uid_suffix = f"{sr.id:04d}"
            enq_uid = f"ENQ-LEG-{uid_suffix}"
            if db.query(ContactEnquiry).filter(ContactEnquiry.enquiry_uid == enq_uid).first():
                enq_uid = f"ENQ-{secrets.token_hex(4).upper()}"
            db.add(
                ContactEnquiry(
                    enquiry_uid=enq_uid,
                    user_id=sr.user_id,
                    full_name=sr.name,
                    email=sr.email,
                    subject=sr.subject,
                    category=cat_map.get(sr.category, "General Enquiry"),
                    message=sr.message,
                    status="Resolved" if sr.status == "resolved" else "New",
                    priority="Medium",
                    is_reviewed=sr.status == "resolved",
                    admin_notes="",
                    created_at=sr.created_at,
                )
            )

    db.commit()
