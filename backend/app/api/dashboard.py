from datetime import timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import ensure_utc, utc_now
from app.models.entities import (
    AIUsageRecord,
    SubscriptionHistory,
    User,
    UserActivitySession,
    UserProfile,
)
from app.services.subscription_service import get_usage_counts, sync_user_subscription

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


class HeartbeatRequest(BaseModel):
    client_session_key: str = Field(..., min_length=6, max_length=128)
    delta_seconds: int = Field(..., ge=0, le=120)


@router.post("/heartbeat")
def record_heartbeat(
    payload: HeartbeatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record genuine active engagement seconds without double counting or counting idle gaps."""
    now = utc_now()
    today = now.date()
    rec = (
        db.query(UserActivitySession)
        .filter(
            UserActivitySession.user_id == user.id,
            UserActivitySession.client_session_key == payload.client_session_key,
            UserActivitySession.activity_date == today,
        )
        .first()
    )
    if not rec:
        rec = UserActivitySession(
            user_id=user.id,
            client_session_key=payload.client_session_key,
            activity_date=today,
            active_seconds=min(payload.delta_seconds, 60),
            started_at=now,
            last_heartbeat_at=now,
        )
        db.add(rec)
    else:
        elapsed = max(0, int((now - ensure_utc(rec.last_heartbeat_at)).total_seconds()))
        # Cap credited time to real elapsed time (and max 60s per heartbeat) to prevent duplicate/forged counts
        credited = min(payload.delta_seconds, elapsed + 2, 60)
        rec.active_seconds += credited
        rec.last_heartbeat_at = now
        rec.ended_at = now
    db.commit()
    return {"recorded": True, "today_session_seconds": rec.active_seconds}


@router.get("/summary")
def get_dashboard_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = sync_user_subscription(db, user.id)
    usage = get_usage_counts(db, user.id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()

    now = utc_now()
    today = now.date()
    week_start = today - timedelta(days=6)

    # Total active time in seconds
    total_active_seconds = int(
        db.query(func.coalesce(func.sum(UserActivitySession.active_seconds), 0))
        .filter(UserActivitySession.user_id == user.id)
        .scalar()
        or 0
    )

    # Daily active time & AI requests over last 7 days
    daily_activity = []
    for offset in range(6, -1, -1):
        d = today - timedelta(days=offset)
        secs = int(
            db.query(func.coalesce(func.sum(UserActivitySession.active_seconds), 0))
            .filter(UserActivitySession.user_id == user.id, UserActivitySession.activity_date == d)
            .scalar()
            or 0
        )
        reqs = int(
            db.query(func.count(AIUsageRecord.id))
            .filter(
                AIUsageRecord.user_id == user.id,
                AIUsageRecord.usage_date == d,
                AIUsageRecord.status == "success",
            )
            .scalar()
            or 0
        )
        daily_activity.append(
            {
                "date": d.isoformat(),
                "label": d.strftime("%a"),
                "minutes": round(secs / 60, 1),
                "requests": reqs,
            }
        )

    # Weekly AI activity over last 4 weeks
    weekly_activity = []
    for w in range(3, -1, -1):
        end_d = today - timedelta(days=w * 7)
        start_d = end_d - timedelta(days=6)
        secs = int(
            db.query(func.coalesce(func.sum(UserActivitySession.active_seconds), 0))
            .filter(
                UserActivitySession.user_id == user.id,
                UserActivitySession.activity_date >= start_d,
                UserActivitySession.activity_date <= end_d,
            )
            .scalar()
            or 0
        )
        reqs = int(
            db.query(func.count(AIUsageRecord.id))
            .filter(
                AIUsageRecord.user_id == user.id,
                AIUsageRecord.usage_date >= start_d,
                AIUsageRecord.usage_date <= end_d,
                AIUsageRecord.status == "success",
            )
            .scalar()
            or 0
        )
        weekly_activity.append(
            {
                "week": f"{start_d.strftime('%b %d')}–{end_d.strftime('%d')}",
                "minutes": round(secs / 60, 1),
                "requests": reqs,
            }
        )

    # Tool usage breakdown (all time successful)
    tool_totals = []
    for tool_key, label in [
        ("chat", "AI Chat"),
        ("resume", "Resume Analyzer"),
        ("summarizer", "Text Summarizer"),
        ("interview", "Interview Prep"),
    ]:
        count = int(
            db.query(func.count(AIUsageRecord.id))
            .filter(
                AIUsageRecord.user_id == user.id,
                AIUsageRecord.tool_name == tool_key,
                AIUsageRecord.status == "success",
            )
            .scalar()
            or 0
        )
        tool_totals.append({"tool": tool_key, "name": label, "count": count})

    total_ai_requests = sum(t["count"] for t in tool_totals)
    today_requests = daily_activity[-1]["requests"] if daily_activity else 0
    week_requests = sum(d["requests"] for d in daily_activity)

    # Recent activities
    recent_ai = (
        db.query(AIUsageRecord)
        .filter(AIUsageRecord.user_id == user.id)
        .order_by(AIUsageRecord.created_at.desc())
        .limit(8)
        .all()
    )
    recent_subs = (
        db.query(SubscriptionHistory)
        .filter(SubscriptionHistory.user_id == user.id)
        .order_by(SubscriptionHistory.created_at.desc())
        .limit(4)
        .all()
    )
    recent_activities = []
    tool_labels = {
        "chat": "Used AI Chat Assistant",
        "resume": "Analyzed a Resume",
        "summarizer": "Summarized Text",
        "interview": "Started Mock Interview",
    }
    for r in recent_ai:
        recent_activities.append(
            {
                "type": "ai_usage",
                "title": tool_labels.get(r.tool_name, r.tool_name),
                "status": r.status,
                "timestamp": r.created_at.isoformat(),
            }
        )
    for s in recent_subs:
        recent_activities.append(
            {
                "type": "subscription",
                "title": f"{s.plan_name} plan ({s.event_type.replace('_', ' ')})",
                "status": "success",
                "timestamp": s.created_at.isoformat(),
            }
        )
    recent_activities.sort(key=lambda x: x["timestamp"], reverse=True)

    return {
        "user_name": user.full_name,
        "onboarding_completed": profile.onboarding_completed if profile else False,
        "subscription": {
            "plan_code": sub.plan_code_snapshot,
            "plan_name": sub.plan_name_snapshot,
            "price_inr": sub.price_inr_snapshot,
            "status": sub.status,
            "starts_at": sub.starts_at.isoformat() if sub.starts_at else None,
            "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
        },
        "metrics": {
            "total_active_seconds": total_active_seconds,
            "today_active_seconds": int(daily_activity[-1]["minutes"] * 60) if daily_activity else 0,
            "total_ai_requests": total_ai_requests,
            "today_requests": today_requests,
            "week_requests": week_requests,
        },
        "usage": usage,
        "charts": {
            "daily_activity": daily_activity,
            "weekly_activity": weekly_activity,
            "tool_usage": tool_totals,
        },
        "recent_activities": recent_activities[:10],
    }
