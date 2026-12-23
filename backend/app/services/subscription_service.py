from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.core.security import ensure_utc, utc_now
from app.models.entities import (
    AIUsageRecord,
    SubscriptionHistory,
    SubscriptionPlan,
    User,
    UserNotification,
    UserSubscription,
)

TOOL_PERIOD_MAP = {
    "chat": "daily",
    "resume": "monthly",
    "summarizer": "daily",
    "interview": "daily",
}

TOOL_LIMIT_FIELD_MAP = {
    "chat": "chat_daily_limit_snapshot",
    "resume": "resume_monthly_limit_snapshot",
    "summarizer": "summarizer_daily_limit_snapshot",
    "interview": "interview_daily_limit_snapshot",
}


def get_free_plan(db: Session) -> SubscriptionPlan:
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == "free").first()
    if not plan:
        raise HTTPException(status_code=500, detail="Default Free subscription plan is not configured.")
    return plan


def assign_free_subscription(db: Session, user_id: int, event_type: str = "initial_free", notes: str = "") -> UserSubscription:
    free_plan = get_free_plan(db)
    now = utc_now()
    sub = db.query(UserSubscription).filter(UserSubscription.user_id == user_id).first()
    if sub:
        sub.plan_id = free_plan.id
        sub.plan_code_snapshot = free_plan.code
        sub.plan_name_snapshot = free_plan.name
        sub.price_inr_snapshot = free_plan.price_inr
        sub.chat_daily_limit_snapshot = free_plan.chat_daily_limit
        sub.resume_monthly_limit_snapshot = free_plan.resume_monthly_limit
        sub.summarizer_daily_limit_snapshot = free_plan.summarizer_daily_limit
        sub.interview_daily_limit_snapshot = free_plan.interview_daily_limit
        sub.status = "active"
        sub.starts_at = now
        sub.expires_at = None
        sub.is_manual_assignment = False
    else:
        sub = UserSubscription(
            user_id=user_id,
            plan_id=free_plan.id,
            plan_code_snapshot=free_plan.code,
            plan_name_snapshot=free_plan.name,
            price_inr_snapshot=free_plan.price_inr,
            chat_daily_limit_snapshot=free_plan.chat_daily_limit,
            resume_monthly_limit_snapshot=free_plan.resume_monthly_limit,
            summarizer_daily_limit_snapshot=free_plan.summarizer_daily_limit,
            interview_daily_limit_snapshot=free_plan.interview_daily_limit,
            status="active",
            starts_at=now,
            expires_at=None,
            is_manual_assignment=False,
        )
        db.add(sub)

    db.add(
        SubscriptionHistory(
            user_id=user_id,
            plan_id=free_plan.id,
            plan_code=free_plan.code,
            plan_name=free_plan.name,
            price_inr=0.0,
            event_type=event_type,
            starts_at=now,
            expires_at=None,
            notes=notes or "Automatic Free plan assignment",
        )
    )
    db.flush()
    return sub


def sync_user_subscription(db: Session, user_id: int) -> UserSubscription:
    """Ensure the user has a subscription record and automatically downgrade expired paid plans to Free."""
    sub = db.query(UserSubscription).filter(UserSubscription.user_id == user_id).first()
    if not sub:
        sub = assign_free_subscription(db, user_id)
        db.commit()
        db.refresh(sub)
        return sub

    now = utc_now()
    expires_at = ensure_utc(sub.expires_at)
    if sub.plan_code_snapshot != "free" and expires_at is not None and now >= expires_at:
        old_name = sub.plan_name_snapshot
        old_code = sub.plan_code_snapshot
        old_plan_id = sub.plan_id
        old_price = sub.price_inr_snapshot
        old_start = sub.starts_at

        db.add(
            SubscriptionHistory(
                user_id=user_id,
                plan_id=old_plan_id,
                plan_code=old_code,
                plan_name=old_name,
                price_inr=old_price,
                event_type="expired",
                starts_at=old_start,
                expires_at=expires_at,
                notes=f"{old_name} subscription expired automatically; history preserved.",
            )
        )
        assign_free_subscription(
            db,
            user_id,
            event_type="returned_to_free",
            notes=f"Automatically returned to Free after {old_name} expired.",
        )
        db.add(
            UserNotification(
                user_id=user_id,
                category="subscription",
                title="Subscription Expired",
                message=f"Your {old_name} plan has expired and your account has been returned to the Free plan. All your history is preserved.",
            )
        )
        db.commit()
        db.refresh(sub)
    return sub


def activate_plan_for_user(
    db: Session,
    user: User,
    plan: SubscriptionPlan,
    event_type: str = "purchased",
    is_manual: bool = False,
    performed_by_user_id: Optional[int] = None,
    notes: str = "",
) -> UserSubscription:
    now = utc_now()
    expires_at = None if plan.code == "free" else now + timedelta(days=plan.duration_days or 30)
    sub = db.query(UserSubscription).filter(UserSubscription.user_id == user.id).first()
    if not sub:
        sub = UserSubscription(user_id=user.id, plan_id=plan.id)
        db.add(sub)

    sub.plan_id = plan.id
    sub.plan_code_snapshot = plan.code
    sub.plan_name_snapshot = plan.name
    sub.price_inr_snapshot = plan.price_inr
    sub.chat_daily_limit_snapshot = plan.chat_daily_limit
    sub.resume_monthly_limit_snapshot = plan.resume_monthly_limit
    sub.summarizer_daily_limit_snapshot = plan.summarizer_daily_limit
    sub.interview_daily_limit_snapshot = plan.interview_daily_limit
    sub.status = "active"
    sub.starts_at = now
    sub.expires_at = expires_at
    sub.is_manual_assignment = is_manual

    db.add(
        SubscriptionHistory(
            user_id=user.id,
            plan_id=plan.id,
            plan_code=plan.code,
            plan_name=plan.name,
            price_inr=0.0 if is_manual else plan.price_inr,
            event_type=event_type,
            starts_at=now,
            expires_at=expires_at,
            notes=notes,
            performed_by_user_id=performed_by_user_id,
        )
    )
    db.flush()
    return sub


def is_paid_subscription_active(sub: UserSubscription) -> bool:
    if sub.plan_code_snapshot == "free" or sub.status != "active":
        return False
    exp = ensure_utc(sub.expires_at)
    return exp is not None and exp > utc_now()


def get_usage_counts(db: Session, user_id: int, sub: Optional[UserSubscription] = None) -> Dict[str, dict]:
    if sub is None:
        sub = sync_user_subscription(db, user_id)
    now = utc_now()
    today = now.date()
    month = now.strftime("%Y-%m")

    daily_tools = [k for k, v in TOOL_PERIOD_MAP.items() if v == "daily"]
    monthly_tools = [k for k, v in TOOL_PERIOD_MAP.items() if v == "monthly"]

    rows = (
        db.query(AIUsageRecord.tool_name, func.count(AIUsageRecord.id))
        .filter(
            AIUsageRecord.user_id == user_id,
            AIUsageRecord.status == "success",
            or_(
                and_(AIUsageRecord.tool_name.in_(daily_tools), AIUsageRecord.usage_date == today),
                and_(AIUsageRecord.tool_name.in_(monthly_tools), AIUsageRecord.usage_month == month),
            ),
        )
        .group_by(AIUsageRecord.tool_name)
        .all()
    )
    used_map = {r[0]: int(r[1] or 0) for r in rows}

    result = {}
    for tool_name, period in TOOL_PERIOD_MAP.items():
        used = used_map.get(tool_name, 0)
        limit = int(getattr(sub, TOOL_LIMIT_FIELD_MAP[tool_name]) or 0)
        result[tool_name] = {
            "used": used,
            "limit": limit,
            "remaining": max(0, limit - used),
            "period": period,
        }
    return result


def enforce_ai_quota(db: Session, user_id: int, tool_name: str) -> Tuple[UserSubscription, int, int]:
    """Verify the user has remaining quota for tool_name.
    Raises HTTP 429 with an informative message when exceeded.
    """
    sub = sync_user_subscription(db, user_id)
    usage = get_usage_counts(db, user_id, sub=sub)[tool_name]
    if usage["remaining"] <= 0:
        period_word = "today" if usage["period"] == "daily" else "this month"
        raise HTTPException(
            status_code=429,
            detail=(
                f"You have reached your {sub.plan_name_snapshot} plan limit for {tool_name} "
                f"({usage['used']}/{usage['limit']} {period_word}). "
                "Upgrade your subscription plan to unlock higher limits."
            ),
        )
    return sub, usage["used"], usage["limit"]


def record_ai_usage(
    db: Session,
    user_id: int,
    tool_name: str,
    plan_code: str,
    status: str = "success",
    tokens_used: int = 0,
) -> AIUsageRecord:
    now = utc_now()
    rec = AIUsageRecord(
        user_id=user_id,
        tool_name=tool_name,
        plan_code_snapshot=plan_code,
        status=status,
        tokens_used=tokens_used,
        usage_date=now.date(),
        usage_month=now.strftime("%Y-%m"),
        created_at=now,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec
