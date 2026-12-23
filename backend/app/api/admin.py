import csv
import io
import json
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_admin
from app.core.config import settings
from app.core.database import get_db
from app.core.security import ensure_utc, generate_secure_token, hash_password, hash_token, utc_now, verify_password
from app.models.entities import (
    AIUsageRecord,
    AdminActivityLog,
    AuthSession,
    ContactEnquiry,
    PasswordResetToken,
    PaymentReceipt,
    PlatformSettings,
    Role,
    SubscriptionHistory,
    SubscriptionPlan,
    SupportRequest,
    Transaction,
    User,
    UserActivitySession,
    UserNotification,
    UserProfile,
    UserSettings,
    UserSubscription,
)
from app.api.settings_support import invalidate_public_config_cache
from app.api.subscriptions_payments import invalidate_public_plans_cache
from app.services.email_service import (
    SANDBOX_RESTRICTION_MESSAGE,
    get_email_config_status,
    is_email_configured,
    send_password_reset_email_with_result,
    send_test_email,
    verify_email_provider_connection,
)
from app.services.gemini_service import is_gemini_configured
from app.services.subscription_service import activate_plan_for_user, assign_free_subscription, sync_user_subscription

admin_router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _log_admin(db: Session, admin: User, action: str, target_type: str = "", target_id: str = "", details: Optional[dict] = None, ip: str = ""):
    db.add(
        AdminActivityLog(
            admin_user_id=admin.id,
            action=action,
            target_type=target_type,
            target_id=str(target_id),
            details_json=json.dumps(details or {}),
            ip_address=ip,
        )
    )


def _user_role_id(db: Session) -> int:
    role = db.query(Role).filter(Role.name == "user").first()
    return role.id if role else 1


def _parse_date_range(range_key: str, start_date: Optional[str], end_date: Optional[str]):
    today = utc_now().date()
    if range_key == "today":
        return today, today
    if range_key == "7d":
        return today - timedelta(days=6), today
    if range_key == "90d":
        return today - timedelta(days=89), today
    if range_key == "custom" and start_date and end_date:
        try:
            s = date.fromisoformat(start_date)
            e = date.fromisoformat(end_date)
            return (s, e) if s <= e else (e, s)
        except ValueError:
            pass
    return today - timedelta(days=29), today


# ---------------------------------------------------------------------------
# A. ADMIN OVERVIEW
# ---------------------------------------------------------------------------
@admin_router.get("/overview")
def admin_overview(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    u_role = _user_role_id(db)
    base_users = db.query(User).filter(User.role_id == u_role, User.is_deleted.is_(False))
    user_counts = (
        db.query(
            func.count(User.id),
            func.coalesce(func.sum(case((User.status == "active", 1), else_=0)), 0),
        )
        .filter(User.role_id == u_role, User.is_deleted.is_(False))
        .one()
    )
    total_users = int(user_counts[0] or 0)
    active_users = int(user_counts[1] or 0)

    # Plan distribution
    plan_dist_rows = (
        db.query(UserSubscription.plan_name_snapshot, UserSubscription.plan_code_snapshot, func.count(UserSubscription.id))
        .join(User, User.id == UserSubscription.user_id)
        .filter(User.role_id == u_role, User.is_deleted.is_(False))
        .group_by(UserSubscription.plan_name_snapshot, UserSubscription.plan_code_snapshot)
        .all()
    )
    plan_distribution = [
        {"name": r[0], "code": r[1], "count": int(r[2])} for r in plan_dist_rows
    ]
    free_users = sum(p["count"] for p in plan_distribution if p["code"] == "free")
    paid_users = sum(p["count"] for p in plan_distribution if p["code"] != "free")

    total_sim_revenue = float(
        db.query(func.coalesce(func.sum(Transaction.amount_inr), 0.0))
        .filter(Transaction.status == "success")
        .scalar()
        or 0.0
    )
    total_ai_requests = int(
        db.query(func.count(AIUsageRecord.id))
        .filter(AIUsageRecord.status == "success")
        .scalar()
        or 0
    )
    new_enquiries_count = int(
        db.query(func.count(ContactEnquiry.id))
        .filter(or_(ContactEnquiry.status == "New", ContactEnquiry.is_reviewed.is_(False)))
        .scalar()
        or 0
    )

    today = utc_now().date()
    start_14d = datetime.combine(today - timedelta(days=13), datetime.min.time(), tzinfo=timezone.utc)
    end_14d = datetime.combine(today + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)

    # Batched 14-day registration & revenue series (2 queries instead of 28 sequential round-trips)
    recent_reg_rows = (
        db.query(User.created_at)
        .filter(User.role_id == u_role, User.is_deleted.is_(False), User.created_at >= start_14d, User.created_at < end_14d)
        .all()
    )
    reg_by_day = {}
    for (ts,) in recent_reg_rows:
        d_key = ensure_utc(ts).date()
        reg_by_day[d_key] = reg_by_day.get(d_key, 0) + 1

    recent_rev_rows = (
        db.query(Transaction.created_at, Transaction.amount_inr)
        .filter(Transaction.status == "success", Transaction.created_at >= start_14d, Transaction.created_at < end_14d)
        .all()
    )
    rev_by_day = {}
    for ts, amt in recent_rev_rows:
        d_key = ensure_utc(ts).date()
        rev_by_day[d_key] = rev_by_day.get(d_key, 0.0) + float(amt or 0.0)

    reg_growth = []
    rev_growth = []
    for offset in range(13, -1, -1):
        d = today - timedelta(days=offset)
        reg_growth.append({"date": d.isoformat(), "label": d.strftime("%b %d"), "users": reg_by_day.get(d, 0)})
        rev_growth.append({"date": d.isoformat(), "label": d.strftime("%b %d"), "revenue": round(rev_by_day.get(d, 0.0), 2)})

    ai_tool_rows = (
        db.query(AIUsageRecord.tool_name, func.count(AIUsageRecord.id))
        .filter(AIUsageRecord.status == "success")
        .group_by(AIUsageRecord.tool_name)
        .all()
    )
    tool_label = {
        "chat": "AI Chat",
        "resume": "Resume Analyzer",
        "summarizer": "Text Summarizer",
        "interview": "Interview Prep",
    }
    ai_usage = [{"tool": r[0], "name": tool_label.get(r[0], r[0]), "count": int(r[1])} for r in ai_tool_rows]
    ai_usage.sort(key=lambda x: x["count"], reverse=True)

    recent_users = base_users.order_by(User.created_at.desc()).limit(6).all()
    recent_txs = db.query(Transaction).order_by(Transaction.created_at.desc()).limit(6).all()
    recent_logs = db.query(AdminActivityLog).order_by(AdminActivityLog.created_at.desc()).limit(8).all()

    return {
        "cards": {
            "total_users": total_users,
            "active_users": active_users,
            "free_users": free_users,
            "paid_subscribers": paid_users,
            "total_simulated_revenue": round(total_sim_revenue, 2),
            "total_ai_requests": total_ai_requests,
            "new_enquiries": new_enquiries_count,
        },
        "charts": {
            "registration_growth": reg_growth,
            "revenue_growth": rev_growth,
            "plan_distribution": plan_distribution,
            "ai_usage": ai_usage,
        },
        "most_used_tool": ai_usage[0] if ai_usage else None,
        "recent_users": [
            {
                "id": u.id,
                "public_id": u.public_id,
                "full_name": u.full_name,
                "email": u.email,
                "status": u.status,
                "created_at": u.created_at.isoformat(),
            }
            for u in recent_users
        ],
        "recent_transactions": [
            {
                "id": t.id,
                "transaction_uid": t.transaction_uid,
                "plan_name": t.plan_name_snapshot,
                "amount_inr": t.amount_inr,
                "status": t.status,
                "payment_method": t.payment_method,
                "created_at": t.created_at.isoformat(),
            }
            for t in recent_txs
        ],
        "recent_admin_activities": [
            {
                "id": l.id,
                "action": l.action,
                "target_type": l.target_type,
                "target_id": l.target_id,
                "created_at": l.created_at.isoformat(),
            }
            for l in recent_logs
        ],
    }


# ---------------------------------------------------------------------------
# B. USER MANAGEMENT
# ---------------------------------------------------------------------------
class AdminCreateUserRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    plan_code: str = "free"


class AdminUpdateUserRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    email: Optional[EmailStr] = None
    status: Optional[str] = Field(None, pattern="^(active|blocked)$")
    mobile_number: Optional[str] = Field(None, max_length=32)


@admin_router.get("/users")
def list_users(
    search: str = "",
    plan: str = "",
    status_filter: str = Query("", alias="status"),
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    u_role = _user_role_id(db)
    q = db.query(User).filter(User.role_id == u_role, User.is_deleted.is_(False))
    if search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(or_(User.full_name.ilike(like), User.email.ilike(like), User.public_id.ilike(like)))
    if status_filter in ("active", "blocked"):
        q = q.filter(User.status == status_filter)
    if date_from:
        try:
            q = q.filter(User.created_at >= datetime.combine(date.fromisoformat(date_from), datetime.min.time(), tzinfo=timezone.utc))
        except ValueError:
            pass
    if date_to:
        try:
            q = q.filter(User.created_at < datetime.combine(date.fromisoformat(date_to) + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc))
        except ValueError:
            pass

    sort_col = {
        "name": User.full_name,
        "email": User.email,
        "last_login_at": User.last_login_at,
        "status": User.status,
    }.get(sort_by, User.created_at)
    q = q.order_by(sort_col.asc() if sort_dir == "asc" else sort_col.desc())

    users = q.all()
    # Batch-load subscriptions in 1 query instead of N+1 sync_user_subscription calls
    sub_map = {}
    if users:
        u_ids = [u.id for u in users]
        for s in db.query(UserSubscription).filter(UserSubscription.user_id.in_(u_ids)).all():
            sub_map[s.user_id] = s
    now = utc_now()
    out = []
    for u in users:
        sub = sub_map.get(u.id)
        if sub is None or (
            sub.plan_code_snapshot != "free"
            and sub.expires_at is not None
            and now >= ensure_utc(sub.expires_at)
        ):
            sub = sync_user_subscription(db, u.id)
        if plan and sub.plan_code_snapshot != plan:
            continue
        out.append(
            {
                "id": u.id,
                "public_id": u.public_id,
                "full_name": u.full_name,
                "email": u.email,
                "plan_code": sub.plan_code_snapshot,
                "plan_name": sub.plan_name_snapshot,
                "joined_at": u.created_at.isoformat(),
                "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
                "status": u.status,
            }
        )
    return {"users": out, "total": len(out)}


@admin_router.post("/users", status_code=201)
def admin_create_user(
    payload: AdminCreateUserRequest,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email already registered.")

    u = User(
        public_id=f"USR-{secrets.token_hex(4).upper()}",
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role_id=_user_role_id(db),
        status="active",
        is_deleted=False,
    )
    db.add(u)
    db.flush()
    db.add(UserProfile(user_id=u.id))
    db.add(UserSettings(user_id=u.id))
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == payload.plan_code).first()
    if plan and plan.code != "free":
        activate_plan_for_user(db, u, plan, event_type="admin_assigned", is_manual=True, performed_by_user_id=admin.id, notes="Assigned on admin user creation")
    else:
        assign_free_subscription(db, u.id, event_type="initial_free", notes="Created by administrator")

    _log_admin(db, admin, "create_user", "user", str(u.id), {"email": email}, get_client_ip(request))
    db.commit()
    return {"id": u.id, "public_id": u.public_id, "message": "User created successfully."}


@admin_router.get("/users/export/csv")
def export_users_csv(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    u_role = _user_role_id(db)
    users = db.query(User).filter(User.role_id == u_role, User.is_deleted.is_(False)).order_by(User.created_at.desc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Public ID", "Full Name", "Email", "Plan", "Status", "Joined At", "Last Login"])
    for u in users:
        sub = sync_user_subscription(db, u.id)
        writer.writerow([
            u.public_id,
            u.full_name,
            u.email,
            sub.plan_name_snapshot,
            u.status,
            u.created_at.isoformat(),
            u.last_login_at.isoformat() if u.last_login_at else "",
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="skillora-users.csv"'},
    )


@admin_router.get("/users/{user_id}")
def get_individual_user_details(user_id: int, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    """Privacy rule: never returns private AI chat content, resume contents, or interview transcripts."""
    u = db.query(User).filter(User.id == user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    profile = db.query(UserProfile).filter(UserProfile.user_id == u.id).first()
    sub = sync_user_subscription(db, u.id)
    sub_history = db.query(SubscriptionHistory).filter(SubscriptionHistory.user_id == u.id).order_by(SubscriptionHistory.created_at.desc()).all()
    txs = db.query(Transaction).filter(Transaction.user_id == u.id).order_by(Transaction.created_at.desc()).all()

    usage_rows = (
        db.query(AIUsageRecord.tool_name, func.count(AIUsageRecord.id))
        .filter(AIUsageRecord.user_id == u.id, AIUsageRecord.status == "success")
        .group_by(AIUsageRecord.tool_name)
        .all()
    )
    ai_stats = {r[0]: int(r[1]) for r in usage_rows}
    activity_seconds = int(
        db.query(func.coalesce(func.sum(UserActivitySession.active_seconds), 0))
        .filter(UserActivitySession.user_id == u.id)
        .scalar()
        or 0
    )
    recent_usage = (
        db.query(AIUsageRecord)
        .filter(AIUsageRecord.user_id == u.id)
        .order_by(AIUsageRecord.created_at.desc())
        .limit(15)
        .all()
    )

    return {
        "user": {
            "id": u.id,
            "public_id": u.public_id,
            "full_name": u.full_name,
            "email": u.email,
            "status": u.status,
            "mobile_number": profile.mobile_number if profile else None,
            "job_title": profile.job_title if profile else None,
            "joined_at": u.created_at.isoformat(),
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        },
        "subscription": {
            "plan_code": sub.plan_code_snapshot,
            "plan_name": sub.plan_name_snapshot,
            "price_inr": sub.price_inr_snapshot,
            "status": sub.status,
            "starts_at": sub.starts_at.isoformat() if sub.starts_at else None,
            "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
            "is_manual_assignment": sub.is_manual_assignment,
        },
        "ai_stats": {
            "chat": ai_stats.get("chat", 0),
            "resume": ai_stats.get("resume", 0),
            "summarizer": ai_stats.get("summarizer", 0),
            "interview": ai_stats.get("interview", 0),
            "total": sum(ai_stats.values()),
            "total_active_seconds": activity_seconds,
        },
        "subscription_history": [
            {
                "id": h.id,
                "plan_name": h.plan_name,
                "event_type": h.event_type,
                "price_inr": h.price_inr,
                "starts_at": h.starts_at.isoformat() if h.starts_at else None,
                "expires_at": h.expires_at.isoformat() if h.expires_at else None,
                "notes": h.notes,
                "created_at": h.created_at.isoformat(),
            }
            for h in sub_history
        ],
        "activity_history": [
            {
                "id": a.id,
                "tool_name": a.tool_name,
                "status": a.status,
                "tokens_used": a.tokens_used,
                "created_at": a.created_at.isoformat(),
            }
            for a in recent_usage
        ],
        "payment_history": [
            {
                "transaction_uid": t.transaction_uid,
                "plan_name": t.plan_name_snapshot,
                "amount_inr": t.amount_inr,
                "method": t.payment_method,
                "status": t.status,
                "created_at": t.created_at.isoformat(),
            }
            for t in txs
        ],
        "privacy_notice": "Private AI chat conversations, uploaded resumes, and interview answers are hidden from administrators.",
    }


@admin_router.put("/users/{user_id}")
def admin_update_user(
    user_id: int,
    payload: AdminUpdateUserRequest,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    u = db.query(User).filter(User.id == user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    if payload.full_name is not None:
        u.full_name = payload.full_name.strip()
    if payload.email is not None:
        new_email = payload.email.strip().lower()
        if db.query(User).filter(User.email == new_email, User.id != u.id).first():
            raise HTTPException(status_code=409, detail="Email is already used by another account.")
        u.email = new_email
    if payload.status is not None:
        u.status = payload.status
    if payload.mobile_number is not None:
        prof = db.query(UserProfile).filter(UserProfile.user_id == u.id).first()
        if prof:
            prof.mobile_number = payload.mobile_number.strip() or None
    _log_admin(db, admin, "update_user", "user", str(u.id), payload.model_dump(exclude_unset=True), get_client_ip(request))
    db.commit()
    return {"message": "User updated successfully."}


@admin_router.post("/users/{user_id}/block")
def block_user(user_id: int, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    u = db.query(User).filter(User.id == user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    u.status = "blocked"
    db.query(AuthSession).filter(AuthSession.user_id == u.id, AuthSession.revoked_at.is_(None)).update({"revoked_at": utc_now()})
    _log_admin(db, admin, "block_user", "user", str(u.id), {"email": u.email}, get_client_ip(request))
    db.commit()
    return {"message": "User account blocked."}


@admin_router.post("/users/{user_id}/unblock")
def unblock_user(user_id: int, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    u = db.query(User).filter(User.id == user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    u.status = "active"
    _log_admin(db, admin, "unblock_user", "user", str(u.id), {"email": u.email}, get_client_ip(request))
    db.commit()
    return {"message": "User account unblocked."}


@admin_router.delete("/users/{user_id}")
def soft_delete_user(user_id: int, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    u = db.query(User).filter(User.id == user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    now = utc_now()
    u.is_deleted = True
    u.status = "deleted"
    u.deleted_at = now
    db.query(AuthSession).filter(AuthSession.user_id == u.id, AuthSession.revoked_at.is_(None)).update({"revoked_at": now})
    _log_admin(db, admin, "soft_delete_user", "user", str(u.id), {"email": u.email}, get_client_ip(request))
    db.commit()
    return {"message": "User account soft-deleted."}


@admin_router.post("/users/{user_id}/send-reset")
def admin_send_password_reset(user_id: int, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    u = db.query(User).filter(User.id == user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    if not is_email_configured():
        raise HTTPException(
            status_code=503,
            detail="Resend API email delivery is not configured on the server (set RESEND_API_KEY). No reset email was sent.",
        )
    raw_token = generate_secure_token(32)
    token_rec = PasswordResetToken(
        user_id=u.id,
        token_hash=hash_token(raw_token),
        expires_at=utc_now() + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES),
    )
    db.add(token_rec)
    db.commit()
    reset_link = settings.build_frontend_url(
        "/reset-password",
        {"token": raw_token},
        request_origin=request.headers.get("origin"),
    )
    sent, status_code, detail = send_password_reset_email_with_result(u.email, u.full_name, reset_link)
    if not sent:
        db.delete(token_rec)
        _log_admin(
            db,
            admin,
            "send_password_reset_failed",
            "user",
            str(u.id),
            {"email": u.email, "provider": "resend", "http_status": status_code},
            get_client_ip(request),
        )
        db.commit()
        if status_code == 403:
            raise HTTPException(status_code=503, detail=SANDBOX_RESTRICTION_MESSAGE)
        raise HTTPException(
            status_code=502,
            detail=detail or "Password reset email delivery failed via Resend API. Check Admin Settings -> Email Delivery.",
        )
    _log_admin(db, admin, "send_password_reset", "user", str(u.id), {"email": u.email, "provider": "resend"}, get_client_ip(request))
    db.commit()
    return {
        "message": f"Password reset email sent to {u.email} via Resend API.",
        "email_sent": True,
        "provider": "resend",
    }


# ---------------------------------------------------------------------------
# D. SUBSCRIPTION MANAGEMENT
# ---------------------------------------------------------------------------
class PlanPayload(BaseModel):
    code: str = Field(..., min_length=2, max_length=50)
    name: str = Field(..., min_length=2, max_length=100)
    description: str = ""
    price_inr: float = Field(..., ge=0)
    duration_days: int = Field(30, ge=1, le=3650)
    chat_daily_limit: int = Field(..., ge=0)
    resume_monthly_limit: int = Field(..., ge=0)
    summarizer_daily_limit: int = Field(..., ge=0)
    interview_daily_limit: int = Field(..., ge=0)
    features: list[str] = []
    is_recommended: bool = False
    is_active: bool = True
    sort_order: int = 10


class AssignSubscriptionRequest(BaseModel):
    user_id: int
    plan_code: str
    event_type: str = Field("admin_assigned", pattern="^(admin_assigned|admin_upgraded|admin_downgraded)$")
    notes: str = ""


@admin_router.get("/subscriptions/plans")
def admin_list_plans(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    plans = db.query(SubscriptionPlan).order_by(SubscriptionPlan.sort_order.asc(), SubscriptionPlan.price_inr.asc()).all()
    count_rows = (
        db.query(UserSubscription.plan_id, func.count(UserSubscription.id))
        .join(User, User.id == UserSubscription.user_id)
        .filter(User.is_deleted.is_(False))
        .group_by(UserSubscription.plan_id)
        .all()
    )
    count_map = {r[0]: int(r[1] or 0) for r in count_rows}
    out = [
        {
            "id": p.id,
            "code": p.code,
            "name": p.name,
            "description": p.description,
            "price_inr": p.price_inr,
            "duration_days": p.duration_days,
            "chat_daily_limit": p.chat_daily_limit,
            "resume_monthly_limit": p.resume_monthly_limit,
            "summarizer_daily_limit": p.summarizer_daily_limit,
            "interview_daily_limit": p.interview_daily_limit,
            "features": json.loads(p.features_json or "[]"),
            "is_recommended": p.is_recommended,
            "is_active": p.is_active,
            "sort_order": p.sort_order,
            "subscribers_count": count_map.get(p.id, 0),
        }
        for p in plans
    ]
    return {"plans": out}


@admin_router.post("/subscriptions/plans", status_code=201)
def admin_create_plan(
    payload: PlanPayload,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().lower()
    if db.query(SubscriptionPlan).filter(SubscriptionPlan.code == code).first():
        raise HTTPException(status_code=409, detail="A plan with this code already exists.")
    plan = SubscriptionPlan(
        code=code,
        name=payload.name.strip(),
        description=payload.description.strip(),
        price_inr=payload.price_inr,
        duration_days=payload.duration_days,
        chat_daily_limit=payload.chat_daily_limit,
        resume_monthly_limit=payload.resume_monthly_limit,
        summarizer_daily_limit=payload.summarizer_daily_limit,
        interview_daily_limit=payload.interview_daily_limit,
        features_json=json.dumps(payload.features),
        is_recommended=payload.is_recommended,
        is_active=payload.is_active,
        sort_order=payload.sort_order,
    )
    db.add(plan)
    db.flush()
    _log_admin(db, admin, "create_plan", "subscription_plan", str(plan.id), {"code": code}, get_client_ip(request))
    db.commit()
    invalidate_public_plans_cache()
    return {"id": plan.id, "message": "Subscription plan created."}


@admin_router.put("/subscriptions/plans/{plan_id}")
def admin_update_plan(
    plan_id: int,
    payload: PlanPayload,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")
    plan.name = payload.name.strip()
    plan.description = payload.description.strip()
    plan.price_inr = payload.price_inr
    plan.duration_days = payload.duration_days
    plan.chat_daily_limit = payload.chat_daily_limit
    plan.resume_monthly_limit = payload.resume_monthly_limit
    plan.summarizer_daily_limit = payload.summarizer_daily_limit
    plan.interview_daily_limit = payload.interview_daily_limit
    plan.features_json = json.dumps(payload.features)
    plan.is_recommended = payload.is_recommended
    plan.is_active = payload.is_active
    plan.sort_order = payload.sort_order
    _log_admin(db, admin, "update_plan", "subscription_plan", str(plan.id), {"name": plan.name, "price": plan.price_inr}, get_client_ip(request))
    db.commit()
    invalidate_public_plans_cache()
    return {"message": "Plan updated. Existing active subscriptions retain their purchase-time snapshots."}


@admin_router.post("/subscriptions/plans/{plan_id}/toggle")
def admin_toggle_plan(plan_id: int, request: Request, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")
    if plan.code == "free":
        raise HTTPException(status_code=400, detail="The default Free plan cannot be disabled.")
    plan.is_active = not plan.is_active
    _log_admin(db, admin, "toggle_plan", "subscription_plan", str(plan.id), {"is_active": plan.is_active}, get_client_ip(request))
    db.commit()
    invalidate_public_plans_cache()
    return {"is_active": plan.is_active}


@admin_router.post("/subscriptions/assign")
def admin_assign_plan(
    payload: AssignSubscriptionRequest,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Manual subscription assignment NEVER creates payment transactions or revenue."""
    u = db.query(User).filter(User.id == payload.user_id, User.role_id == _user_role_id(db), User.is_deleted.is_(False)).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.code == payload.plan_code).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found.")

    if plan.code == "free":
        sub = assign_free_subscription(db, u.id, event_type=payload.event_type, notes=payload.notes or "Manually moved to Free by admin")
    else:
        sub = activate_plan_for_user(
            db,
            u,
            plan,
            event_type=payload.event_type,
            is_manual=True,
            performed_by_user_id=admin.id,
            notes=payload.notes or f"Manual {payload.event_type.replace('_', ' ')} by administrator (no payment record created)",
        )
    db.add(
        UserNotification(
            user_id=u.id,
            category="subscription",
            title="Subscription Updated",
            message=f"An administrator updated your subscription to the {plan.name} plan.",
        )
    )
    _log_admin(db, admin, "assign_subscription", "user", str(u.id), {"plan": plan.code, "event_type": payload.event_type}, get_client_ip(request))
    db.commit()
    return {
        "message": f"User moved to {plan.name} plan manually (no payment record created).",
        "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
    }


@admin_router.get("/subscriptions/subscribers")
def admin_subscribers(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    rows = (
        db.query(UserSubscription, User)
        .join(User, User.id == UserSubscription.user_id)
        .filter(User.role_id == _user_role_id(db), User.is_deleted.is_(False))
        .order_by(UserSubscription.updated_at.desc())
        .all()
    )
    return {
        "subscribers": [
            {
                "user_id": u.id,
                "public_id": u.public_id,
                "full_name": u.full_name,
                "email": u.email,
                "plan_code": s.plan_code_snapshot,
                "plan_name": s.plan_name_snapshot,
                "price_inr": s.price_inr_snapshot,
                "status": s.status,
                "is_manual": s.is_manual_assignment,
                "starts_at": s.starts_at.isoformat() if s.starts_at else None,
                "expires_at": s.expires_at.isoformat() if s.expires_at else None,
            }
            for s, u in rows
        ]
    }


@admin_router.get("/subscriptions/history")
def admin_subscription_history(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    rows = (
        db.query(SubscriptionHistory, User)
        .join(User, User.id == SubscriptionHistory.user_id)
        .order_by(SubscriptionHistory.created_at.desc())
        .limit(100)
        .all()
    )
    return {
        "history": [
            {
                "id": h.id,
                "user_name": u.full_name,
                "user_email": u.email,
                "plan_name": h.plan_name,
                "event_type": h.event_type,
                "price_inr": h.price_inr,
                "starts_at": h.starts_at.isoformat() if h.starts_at else None,
                "expires_at": h.expires_at.isoformat() if h.expires_at else None,
                "notes": h.notes,
                "created_at": h.created_at.isoformat(),
            }
            for h, u in rows
        ]
    }


# ---------------------------------------------------------------------------
# E. TRANSACTIONS
# ---------------------------------------------------------------------------
@admin_router.get("/transactions")
def admin_list_transactions(
    search: str = "",
    plan: str = "",
    status_filter: str = Query("", alias="status"),
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Transaction, User).join(User, User.id == Transaction.user_id)
    if search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(or_(Transaction.transaction_uid.ilike(like), User.full_name.ilike(like), User.email.ilike(like)))
    if plan:
        q = q.filter(Transaction.plan_code_snapshot == plan)
    if status_filter:
        q = q.filter(Transaction.status == status_filter)
    if date_from:
        try:
            q = q.filter(Transaction.created_at >= datetime.combine(date.fromisoformat(date_from), datetime.min.time(), tzinfo=timezone.utc))
        except ValueError:
            pass
    if date_to:
        try:
            q = q.filter(Transaction.created_at < datetime.combine(date.fromisoformat(date_to) + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc))
        except ValueError:
            pass

    rows = q.order_by(Transaction.created_at.desc()).all()
    total_sim_rev = sum(t.amount_inr for t, _ in rows if t.status == "success")
    return {
        "total_simulated_revenue": round(float(total_sim_rev), 2),
        "transactions": [
            {
                "id": t.id,
                "transaction_uid": t.transaction_uid,
                "user_id": u.id,
                "user_name": u.full_name,
                "user_email": u.email,
                "plan_code": t.plan_code_snapshot,
                "plan_name": t.plan_name_snapshot,
                "amount_inr": t.amount_inr,
                "payment_method": t.payment_method,
                "status": t.status,
                "is_simulated": t.is_simulated,
                "failure_reason": t.failure_reason,
                "created_at": t.created_at.isoformat(),
                "completed_at": t.completed_at.isoformat() if t.completed_at else None,
            }
            for t, u in rows
        ],
    }


@admin_router.get("/transactions/export/csv")
def export_transactions_csv(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    rows = db.query(Transaction, User).join(User, User.id == Transaction.user_id).order_by(Transaction.created_at.desc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Transaction ID", "User", "Email", "Plan", "Amount (INR)", "Method", "Status", "Simulated", "Date"])
    for t, u in rows:
        writer.writerow([
            t.transaction_uid,
            u.full_name,
            u.email,
            t.plan_name_snapshot,
            f"{t.amount_inr:.2f}",
            t.payment_method,
            t.status,
            "Yes" if t.is_simulated else "No",
            t.created_at.isoformat(),
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="skillora-transactions.csv"'},
    )


@admin_router.get("/transactions/{tx_id}/receipt")
def admin_get_tx_receipt(tx_id: int, admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    receipt = db.query(PaymentReceipt).filter(PaymentReceipt.transaction_id == tx_id).first()
    if not receipt:
        raise HTTPException(status_code=404, detail="No receipt found for this transaction.")
    return json.loads(receipt.receipt_data_json)


# ---------------------------------------------------------------------------
# F. ANALYTICS
# ---------------------------------------------------------------------------
@admin_router.get("/analytics")
def admin_analytics(
    range_key: str = Query("30d", alias="range"),
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    s_date, e_date = _parse_date_range(range_key, start_date, end_date)
    s_dt = datetime.combine(s_date, datetime.min.time(), tzinfo=timezone.utc)
    e_dt = datetime.combine(e_date + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    u_role = _user_role_id(db)

    # User analytics (1 conditional aggregate query instead of 3 separate COUNTs)
    u_row = (
        db.query(
            func.count(User.id),
            func.coalesce(func.sum(case((User.created_at >= s_dt, case((User.created_at < e_dt, 1), else_=0)), else_=0)), 0),
            func.coalesce(func.sum(case((User.status == "active", 1), else_=0)), 0),
        )
        .filter(User.role_id == u_role, User.is_deleted.is_(False))
        .one()
    )
    total_users = int(u_row[0] or 0)
    new_users = int(u_row[1] or 0)
    active_users = int(u_row[2] or 0)
    inactive_users = max(0, total_users - active_users)

    # Growth series (1 range query bucketed in Python instead of up to 30 serial COUNT queries)
    created_rows = (
        db.query(User.created_at)
        .filter(User.role_id == u_role, User.is_deleted.is_(False), User.created_at >= s_dt, User.created_at < e_dt)
        .all()
    )
    created_by_day = {}
    for (ts,) in created_rows:
        d_key = ensure_utc(ts).date()
        created_by_day[d_key] = created_by_day.get(d_key, 0) + 1

    num_days = max(1, (e_date - s_date).days + 1)
    step = max(1, num_days // 20)
    user_series = []
    cur = s_date
    while cur <= e_date:
        nxt = min(e_date, cur + timedelta(days=step - 1))
        cnt = sum(created_by_day.get(cur + timedelta(days=i), 0) for i in range((nxt - cur).days + 1))
        user_series.append({"label": cur.strftime("%b %d"), "new_users": int(cnt)})
        cur = nxt + timedelta(days=1)

    # Subscription analytics
    plan_rows = (
        db.query(UserSubscription.plan_name_snapshot, UserSubscription.plan_code_snapshot, func.count(UserSubscription.id))
        .join(User, User.id == UserSubscription.user_id)
        .filter(User.role_id == u_role, User.is_deleted.is_(False))
        .group_by(UserSubscription.plan_name_snapshot, UserSubscription.plan_code_snapshot)
        .all()
    )
    by_plan = [{"name": r[0], "code": r[1], "count": int(r[2])} for r in plan_rows]
    free_cnt = sum(x["count"] for x in by_plan if x["code"] == "free")
    paid_cnt = sum(x["count"] for x in by_plan if x["code"] != "free")
    upgrades = db.query(func.count(SubscriptionHistory.id)).filter(SubscriptionHistory.event_type.in_(["purchased", "admin_upgraded"]), SubscriptionHistory.created_at >= s_dt, SubscriptionHistory.created_at < e_dt).scalar() or 0
    cancellations = db.query(func.count(SubscriptionHistory.id)).filter(SubscriptionHistory.event_type.in_(["expired", "cancelled"]), SubscriptionHistory.created_at >= s_dt, SubscriptionHistory.created_at < e_dt).scalar() or 0

    # Revenue analytics
    txs_range = db.query(Transaction).filter(Transaction.created_at >= s_dt, Transaction.created_at < e_dt).all()
    total_sim_rev = sum(t.amount_inr for t in txs_range if t.status == "success")
    success_tx = sum(1 for t in txs_range if t.status == "success")
    failed_tx = sum(1 for t in txs_range if t.status in ("failed", "cancelled"))
    rev_by_plan_map = {}
    for t in txs_range:
        if t.status == "success":
            rev_by_plan_map[t.plan_name_snapshot] = rev_by_plan_map.get(t.plan_name_snapshot, 0.0) + t.amount_inr
    rev_by_plan = [{"name": k, "revenue": round(v, 2)} for k, v in rev_by_plan_map.items()]

    # AI usage analytics
    ai_range = db.query(AIUsageRecord).filter(AIUsageRecord.usage_date >= s_date, AIUsageRecord.usage_date <= e_date, AIUsageRecord.status == "success").all()
    tool_counts = {"chat": 0, "resume": 0, "summarizer": 0, "interview": 0}
    ai_by_plan_map = {}
    for r in ai_range:
        tool_counts[r.tool_name] = tool_counts.get(r.tool_name, 0) + 1
        ai_by_plan_map[r.plan_code_snapshot] = ai_by_plan_map.get(r.plan_code_snapshot, 0) + 1

    tool_series = [
        {"tool": "chat", "name": "AI Chat", "count": tool_counts["chat"]},
        {"tool": "resume", "name": "Resume Analyzer", "count": tool_counts["resume"]},
        {"tool": "summarizer", "name": "Text Summarizer", "count": tool_counts["summarizer"]},
        {"tool": "interview", "name": "Interview Prep", "count": tool_counts["interview"]},
    ]
    most_pop_tool = max(tool_series, key=lambda x: x["count"])["name"] if any(t["count"] > 0 for t in tool_series) else "N/A"
    most_pop_plan = max(by_plan, key=lambda x: x["count"])["name"] if by_plan else "N/A"

    return {
        "range": {"key": range_key, "start": s_date.isoformat(), "end": e_date.isoformat()},
        "users": {
            "total": int(total_users),
            "new_in_range": int(new_users),
            "active": int(active_users),
            "inactive": int(inactive_users),
            "retention_rate": round((active_users / total_users) * 100, 1) if total_users else 0.0,
            "growth_series": user_series,
        },
        "subscriptions": {
            "free_users": free_cnt,
            "paid_users": paid_cnt,
            "most_popular_plan": most_pop_plan,
            "upgrades": int(upgrades),
            "cancellations_or_expiries": int(cancellations),
            "by_plan": by_plan,
        },
        "revenue": {
            "total_simulated_revenue": round(float(total_sim_rev), 2),
            "successful_payments": success_tx,
            "failed_or_cancelled_payments": failed_tx,
            "by_plan": rev_by_plan,
        },
        "ai_usage": {
            "total_requests": len(ai_range),
            "most_popular_tool": most_pop_tool,
            "by_tool": tool_series,
            "by_plan": [{"plan": k.title(), "count": v} for k, v in ai_by_plan_map.items()],
        },
    }


# ---------------------------------------------------------------------------
# G. ADMIN SETTINGS & SYSTEM HEALTH
# ---------------------------------------------------------------------------
class PlatformSettingsUpdate(BaseModel):
    site_name: Optional[str] = Field(None, min_length=2, max_length=100)
    tagline: Optional[str] = Field(None, max_length=200)
    logo_url: Optional[str] = Field(None, max_length=500)
    support_email: Optional[EmailStr] = None
    maintenance_mode: Optional[bool] = None
    maintenance_message: Optional[str] = Field(None, max_length=500)
    alert_new_user: Optional[bool] = None
    alert_subscription: Optional[bool] = None
    alert_transaction: Optional[bool] = None
    alert_ai_failure: Optional[bool] = None


class AdminProfileUpdate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr


class AdminPasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=6, max_length=128)


@admin_router.get("/settings")
def get_admin_settings(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    ps = db.query(PlatformSettings).first()
    if not ps:
        ps = PlatformSettings()
        db.add(ps)
        db.commit()
        db.refresh(ps)
    return {
        "profile": {
            "id": admin.id,
            "public_id": admin.public_id,
            "full_name": admin.full_name,
            "email": admin.email,
            "last_login_at": admin.last_login_at.isoformat() if admin.last_login_at else None,
        },
        "platform": {
            "site_name": ps.site_name,
            "tagline": ps.tagline,
            "logo_url": ps.logo_url,
            "support_email": ps.support_email,
            "maintenance_mode": ps.maintenance_mode,
            "maintenance_message": ps.maintenance_message,
            "alert_new_user": ps.alert_new_user,
            "alert_subscription": ps.alert_subscription,
            "alert_transaction": ps.alert_transaction,
            "alert_ai_failure": ps.alert_ai_failure,
        },
    }


@admin_router.put("/settings")
def update_platform_settings(
    payload: PlatformSettingsUpdate,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    ps = db.query(PlatformSettings).first()
    if not ps:
        ps = PlatformSettings()
        db.add(ps)
    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(ps, k, v)
    _log_admin(db, admin, "update_platform_settings", "platform", "1", updates, get_client_ip(request))
    db.commit()
    invalidate_public_config_cache()
    return {"message": "Platform settings saved successfully."}


@admin_router.put("/settings/profile")
def update_admin_profile(
    payload: AdminProfileUpdate,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    new_email = payload.email.strip().lower()
    if db.query(User).filter(User.email == new_email, User.id != admin.id).first():
        raise HTTPException(status_code=409, detail="Email is already in use.")
    admin.full_name = payload.full_name.strip()
    admin.email = new_email
    _log_admin(db, admin, "update_admin_profile", "admin", str(admin.id), {"email": new_email}, get_client_ip(request))
    db.commit()
    return {"message": "Admin profile updated."}


@admin_router.post("/settings/change-password")
def change_admin_password(
    payload: AdminPasswordChange,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, admin.password_hash or ""):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    admin.password_hash = hash_password(payload.new_password)
    _log_admin(db, admin, "admin_password_changed", "admin", str(admin.id), {}, get_client_ip(request))
    db.commit()
    return {"message": "Administrator password updated."}


@admin_router.get("/settings/system-health")
def system_health(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.query(Role).count()
    except Exception:
        db_ok = False
    open_tickets = db.query(func.count(SupportRequest.id)).filter(SupportRequest.status == "open").scalar() or 0
    missing_oauth = []
    if not (settings.GOOGLE_CLIENT_ID or "").strip():
        missing_oauth.append("GOOGLE_CLIENT_ID")
    if not (settings.GOOGLE_CLIENT_SECRET or "").strip():
        missing_oauth.append("GOOGLE_CLIENT_SECRET")
    if not (settings.GOOGLE_REDIRECT_URI or "").strip():
        missing_oauth.append("GOOGLE_REDIRECT_URI")
    expected_redirect = f"{settings.resolve_frontend_url().rstrip('/')}/auth/google/callback"
    redirect_warning = None
    if settings.APP_ENV == "production" and (
        "localhost" in (settings.GOOGLE_REDIRECT_URI or "")
        or "127.0.0.1" in (settings.GOOGLE_REDIRECT_URI or "")
    ):
        redirect_warning = f"GOOGLE_REDIRECT_URI points to localhost in production. Update it to {expected_redirect}."
    email_status = get_email_config_status()
    return {
        "backend_status": "healthy",
        "database_status": "connected" if db_ok else "error",
        "database_engine": "postgresql" if settings.normalized_database_url.startswith("postgresql") else "sqlite",
        "gemini_api_configured": is_gemini_configured(),
        "gemini_model": settings.GEMINI_MODEL,
        "email_configured": email_status["configured"],
        "email_provider": email_status["provider"],
        "email_transport": email_status["transport"],
        "email_sender": email_status["sender_email"],
        "email_from": email_status["from_address"],
        "email_sandbox_mode": email_status["sandbox_mode"],
        "email_sandbox_recipient": email_status["sandbox_recipient"],
        "email_missing": email_status["missing"],
        "email_warnings": email_status["warnings"],
        "resend_configured": email_status["resend_configured"],
        "google_oauth_configured": len(missing_oauth) == 0,
        "google_oauth_missing": missing_oauth,
        "google_oauth_redirect_warning": redirect_warning,
        "expected_google_redirect_uri": expected_redirect,
        "google_redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "app_version": settings.APP_VERSION,
        "environment": settings.APP_ENV,
        "open_support_requests": int(open_tickets),
    }


@admin_router.post("/settings/test-gemini")
async def test_gemini_connection(admin: User = Depends(get_current_admin)):
    """Verify the configured GEMINI_API_KEY and GEMINI_MODEL against Google Gemini."""
    import time
    from app.services.gemini_service import GeminiServiceError, generate_content

    if not is_gemini_configured():
        return {"ok": False, "message": "GEMINI_API_KEY is missing in server environment variables."}
    start = time.monotonic()
    try:
        text, tokens = await generate_content(
            contents=[{"role": "user", "parts": [{"text": "Reply with exactly: OK"}]}],
            temperature=0.0,
            max_output_tokens=16,
        )
        ms = int((time.monotonic() - start) * 1000)
        return {
            "ok": True,
            "model": settings.GEMINI_MODEL,
            "latency_ms": ms,
            "tokens_used": tokens,
            "message": f"Connected to {settings.GEMINI_MODEL} ({ms} ms). Response: {text[:40]}",
        }
    except GeminiServiceError as exc:
        return {"ok": False, "message": exc.message}


@admin_router.post("/settings/test-email")
def test_email_provider(admin: User = Depends(get_current_admin)):
    """Verify Resend HTTPS API configuration without faking success."""
    return verify_email_provider_connection()


@admin_router.post("/settings/send-test-email")
def send_admin_test_email(admin: User = Depends(get_current_admin)):
    """Send a real test email via Resend HTTPS API to the configured Resend account email."""
    ok, status_code, recipient, message = send_test_email(admin.full_name)
    return {
        "ok": ok,
        "provider": "resend" if is_email_configured() else "none",
        "transport": "HTTPS (port 443)",
        "recipient": recipient,
        "status_code": status_code,
        "message": message,
    }


@admin_router.post("/settings/test-google-oauth")
def test_google_oauth_config(admin: User = Depends(get_current_admin)):
    """Verify Google OAuth 2.0 environment variables are complete."""
    missing = []
    if not settings.GOOGLE_CLIENT_ID:
        missing.append("GOOGLE_CLIENT_ID")
    if not settings.GOOGLE_CLIENT_SECRET:
        missing.append("GOOGLE_CLIENT_SECRET")
    if not settings.GOOGLE_REDIRECT_URI:
        missing.append("GOOGLE_REDIRECT_URI")
    if missing:
        return {"ok": False, "message": f"Missing in server environment variables: {', '.join(missing)}"}
    expected_redirect = f"{settings.resolve_frontend_url().rstrip('/')}/auth/google/callback"
    if settings.APP_ENV == "production" and (
        "localhost" in settings.GOOGLE_REDIRECT_URI or "127.0.0.1" in settings.GOOGLE_REDIRECT_URI
    ):
        return {
            "ok": False,
            "message": f"GOOGLE_REDIRECT_URI points to localhost in production. Set it to {expected_redirect} in Render and Google Cloud Console.",
        }
    return {
        "ok": True,
        "message": f"Google OAuth configured. Redirect URI: {settings.GOOGLE_REDIRECT_URI}",
    }


@admin_router.get("/settings/audit-logs")
def get_audit_logs(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    logs = db.query(AdminActivityLog).order_by(AdminActivityLog.created_at.desc()).limit(60).all()
    return {
        "logs": [
            {
                "id": l.id,
                "action": l.action,
                "target_type": l.target_type,
                "target_id": l.target_id,
                "ip_address": l.ip_address,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ]
    }


@admin_router.get("/settings/sessions")
def get_admin_sessions(admin: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    sessions = (
        db.query(AuthSession)
        .filter(AuthSession.user_id == admin.id, AuthSession.revoked_at.is_(None))
        .order_by(AuthSession.last_used_at.desc())
        .all()
    )
    return {
        "sessions": [
            {
                "id": s.id,
                "ip_address": s.ip_address,
                "user_agent": s.user_agent,
                "created_at": s.created_at.isoformat(),
                "last_used_at": s.last_used_at.isoformat(),
                "expires_at": s.expires_at.isoformat(),
            }
            for s in sessions
        ]
    }
