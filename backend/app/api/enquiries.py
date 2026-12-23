import json
import math
import re
import secrets
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_admin
from app.core.database import get_db
from app.core.security import decode_access_token, utc_now
from app.models.entities import AdminActivityLog, ContactEnquiry, EnquiryReply, User
from app.services.email_service import (
    SANDBOX_RESTRICTION_MESSAGE,
    get_active_email_provider,
    get_email_config_status,
    is_email_configured,
    send_enquiry_reply_email_with_result,
)

public_enquiry_router = APIRouter(prefix="/api/enquiries", tags=["Contact Enquiries"])
admin_enquiry_router = APIRouter(prefix="/api/admin/enquiries", tags=["Admin Enquiries"])

ENQUIRY_CATEGORIES = [
    "General Enquiry",
    "Technical Support",
    "Account Issues",
    "Subscription and Billing",
    "AI Tools Support",
    "Feedback and Suggestions",
    "Other",
]

ENQUIRY_STATUSES = ["New", "In Progress", "Resolved", "Closed"]
ENQUIRY_PRIORITIES = ["Low", "Medium", "High"]


def _sanitize_text(val: str) -> str:
    # Strip control chars (except newlines/tabs) and trim whitespace
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", val or "")
    return cleaned.strip()


def _optional_authenticated_user(request: Request, db: Session) -> Optional[User]:
    auth_header = request.headers.get("authorization") or ""
    token = None
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
    elif request.cookies.get("skillora_access_token"):
        token = request.cookies.get("skillora_access_token")
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        return None
    try:
        uid = int(payload["sub"])
    except (ValueError, TypeError):
        return None
    return db.query(User).filter(User.id == uid, User.is_deleted.is_(False)).first()


def _log_admin(db: Session, admin: User, action: str, target_id: str, details: dict, ip: str):
    db.add(
        AdminActivityLog(
            admin_user_id=admin.id,
            action=action,
            target_type="contact_enquiry",
            target_id=target_id,
            details_json=json.dumps(details),
            ip_address=ip,
        )
    )


class CreateEnquiryRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    subject: str = Field(..., min_length=3, max_length=200)
    category: str = Field("General Enquiry", max_length=64)
    message: str = Field(..., min_length=10, max_length=5000)


class UpdateEnquiryRequest(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    admin_notes: Optional[str] = Field(None, max_length=5000)
    is_reviewed: Optional[bool] = None


class ReplyEnquiryRequest(BaseModel):
    reply_message: str = Field(..., min_length=2, max_length=5000)
    send_email: bool = True


def _serialize_summary(e: ContactEnquiry) -> dict:
    return {
        "id": e.id,
        "enquiry_uid": e.enquiry_uid,
        "full_name": e.full_name,
        "email": e.email,
        "subject": e.subject,
        "category": e.category,
        "status": e.status,
        "priority": e.priority,
        "is_reviewed": e.is_reviewed,
        "user_id": e.user_id,
        "replies_count": len(e.replies) if e.replies is not None else 0,
        "created_at": e.created_at.isoformat(),
        "updated_at": e.updated_at.isoformat(),
    }


def _serialize_detail(e: ContactEnquiry, db: Session) -> dict:
    linked_user = None
    if e.user_id:
        u = db.query(User).filter(User.id == e.user_id).first()
        if u:
            linked_user = {
                "id": u.id,
                "public_id": u.public_id,
                "full_name": u.full_name,
                "email": u.email,
                "status": u.status,
            }
    return {
        **_serialize_summary(e),
        "message": e.message,
        "admin_notes": e.admin_notes or "",
        "linked_user": linked_user,
        "email_configured": is_email_configured(),
        "email_provider": get_active_email_provider(),
        "email_from": get_email_config_status()["from_address"],
        "email_sandbox_mode": get_email_config_status()["sandbox_mode"],
        "email_sandbox_recipient": get_email_config_status()["sandbox_recipient"],
        "replies": [
            {
                "id": r.id,
                "admin_name": r.admin_name,
                "reply_message": r.reply_message,
                "email_status": r.email_status,
                "email_error": r.email_error,
                "sent_at": r.sent_at.isoformat() if r.sent_at else None,
                "created_at": r.created_at.isoformat(),
            }
            for r in e.replies
        ],
    }


@public_enquiry_router.get("/categories")
def get_categories():
    return {"categories": ENQUIRY_CATEGORIES}


@public_enquiry_router.post("", status_code=status.HTTP_201_CREATED)
def submit_contact_enquiry(
    payload: CreateEnquiryRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Public contact enquiry submission (supports visitors and logged-in users)."""
    full_name = _sanitize_text(payload.full_name)
    email = payload.email.strip().lower()
    subject = _sanitize_text(payload.subject)
    category = payload.category.strip()
    message = _sanitize_text(payload.message)
    ip = get_client_ip(request)

    if len(full_name) < 2:
        raise HTTPException(status_code=400, detail="Full name must be at least 2 characters.")
    if len(subject) < 3:
        raise HTTPException(status_code=400, detail="Subject must be at least 3 characters.")
    if len(message) < 10:
        raise HTTPException(status_code=400, detail="Message must be at least 10 characters.")
    if category not in ENQUIRY_CATEGORIES:
        raise HTTPException(status_code=400, detail="Invalid enquiry category.")

    # Duplicate click / spam guard (same email + subject within 60 seconds)
    cutoff = utc_now() - timedelta(seconds=60)
    dup = (
        db.query(ContactEnquiry)
        .filter(
            ContactEnquiry.email == email,
            ContactEnquiry.subject == subject,
            ContactEnquiry.created_at >= cutoff,
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=429,
            detail="A matching enquiry was just submitted. Please wait a moment before sending again.",
        )

    # Anti-spam per-IP burst cap (max 10 enquiries per IP per hour)
    hour_cutoff = utc_now() - timedelta(hours=1)
    ip_count = (
        db.query(func.count(ContactEnquiry.id))
        .filter(ContactEnquiry.ip_address == ip, ContactEnquiry.created_at >= hour_cutoff)
        .scalar()
        or 0
    )
    if ip_count >= 10:
        raise HTTPException(
            status_code=429,
            detail="Too many enquiries submitted from your network. Please try again later.",
        )

    linked_user = _optional_authenticated_user(request, db)
    enquiry_uid = f"ENQ-{utc_now().strftime('%y%m%d')}-{secrets.token_hex(3).upper()}"

    enquiry = ContactEnquiry(
        enquiry_uid=enquiry_uid,
        user_id=linked_user.id if linked_user else None,
        full_name=full_name,
        email=email,
        subject=subject,
        category=category,
        message=message,
        status="New",
        priority="Medium",
        is_reviewed=False,
        admin_notes="",
        ip_address=ip,
    )
    db.add(enquiry)
    db.commit()
    db.refresh(enquiry)

    return {
        "id": enquiry.id,
        "enquiry_uid": enquiry.enquiry_uid,
        "status": enquiry.status,
        "message": f"Thank you! Your enquiry ({enquiry.enquiry_uid}) has been submitted successfully. Our team will review it shortly.",
    }


@admin_enquiry_router.get("/summary")
def admin_enquiries_summary(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    row = (
        db.query(
            func.count(ContactEnquiry.id),
            func.coalesce(func.sum(case((ContactEnquiry.status == "New", 1), else_=0)), 0),
            func.coalesce(func.sum(case((ContactEnquiry.status == "In Progress", 1), else_=0)), 0),
            func.coalesce(func.sum(case((ContactEnquiry.status == "Resolved", 1), else_=0)), 0),
            func.coalesce(func.sum(case((ContactEnquiry.status == "Closed", 1), else_=0)), 0),
            func.coalesce(func.sum(case((ContactEnquiry.is_reviewed.is_(False), 1), else_=0)), 0),
        )
        .one()
    )
    return {
        "total": int(row[0] or 0),
        "new": int(row[1] or 0),
        "in_progress": int(row[2] or 0),
        "resolved": int(row[3] or 0),
        "closed": int(row[4] or 0),
        "unread": int(row[5] or 0),
        "email_configured": is_email_configured(),
        "email_provider": get_active_email_provider(),
        "email_sandbox_mode": get_email_config_status()["sandbox_mode"],
        "email_sandbox_recipient": get_email_config_status()["sandbox_recipient"],
    }


@admin_enquiry_router.get("")
def admin_list_enquiries(
    search: str = "",
    status_filter: str = Query("", alias="status"),
    category: str = "",
    priority: str = "",
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(ContactEnquiry)
    if search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(
                ContactEnquiry.enquiry_uid.ilike(like),
                ContactEnquiry.full_name.ilike(like),
                ContactEnquiry.email.ilike(like),
                ContactEnquiry.subject.ilike(like),
            )
        )
    if status_filter in ENQUIRY_STATUSES:
        q = q.filter(ContactEnquiry.status == status_filter)
    if category in ENQUIRY_CATEGORIES:
        q = q.filter(ContactEnquiry.category == category)
    if priority in ENQUIRY_PRIORITIES:
        q = q.filter(ContactEnquiry.priority == priority)

    total = int(q.count())
    total_pages = max(1, math.ceil(total / page_size))
    items = (
        q.order_by(ContactEnquiry.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    # Batch-load reply counts in 1 query instead of lazy-loading replies per enquiry (N+1)
    reply_counts = {}
    if items:
        e_ids = [e.id for e in items]
        rc_rows = (
            db.query(EnquiryReply.enquiry_id, func.count(EnquiryReply.id))
            .filter(EnquiryReply.enquiry_id.in_(e_ids))
            .group_by(EnquiryReply.enquiry_id)
            .all()
        )
        reply_counts = {r[0]: int(r[1] or 0) for r in rc_rows}

    return {
        "enquiries": [
            {
                "id": e.id,
                "enquiry_uid": e.enquiry_uid,
                "full_name": e.full_name,
                "email": e.email,
                "subject": e.subject,
                "category": e.category,
                "status": e.status,
                "priority": e.priority,
                "is_reviewed": e.is_reviewed,
                "user_id": e.user_id,
                "replies_count": reply_counts.get(e.id, 0),
                "created_at": e.created_at.isoformat(),
                "updated_at": e.updated_at.isoformat(),
            }
            for e in items
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@admin_enquiry_router.get("/{enquiry_id}")
def admin_get_enquiry_detail(
    enquiry_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    e = db.query(ContactEnquiry).filter(ContactEnquiry.id == enquiry_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Enquiry not found.")
    return _serialize_detail(e, db)


@admin_enquiry_router.patch("/{enquiry_id}")
def admin_update_enquiry(
    enquiry_id: int,
    payload: UpdateEnquiryRequest,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    e = db.query(ContactEnquiry).filter(ContactEnquiry.id == enquiry_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    changes = {}
    if payload.status is not None:
        if payload.status not in ENQUIRY_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid enquiry status.")
        e.status = payload.status
        changes["status"] = payload.status
    if payload.priority is not None:
        if payload.priority not in ENQUIRY_PRIORITIES:
            raise HTTPException(status_code=400, detail="Invalid enquiry priority.")
        e.priority = payload.priority
        changes["priority"] = payload.priority
    if payload.admin_notes is not None:
        e.admin_notes = _sanitize_text(payload.admin_notes)
        changes["admin_notes_updated"] = True
    if payload.is_reviewed is not None:
        e.is_reviewed = payload.is_reviewed
        changes["is_reviewed"] = payload.is_reviewed

    e.updated_at = utc_now()
    _log_admin(db, admin, "update_enquiry", str(e.id), changes, get_client_ip(request))
    db.commit()
    db.refresh(e)
    return _serialize_detail(e, db)


@admin_enquiry_router.post("/{enquiry_id}/reply", status_code=status.HTTP_201_CREATED)
def admin_reply_enquiry(
    enquiry_id: int,
    payload: ReplyEnquiryRequest,
    request: Request,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    e = db.query(ContactEnquiry).filter(ContactEnquiry.id == enquiry_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    reply_text = _sanitize_text(payload.reply_message)
    if len(reply_text) < 2:
        raise HTTPException(status_code=400, detail="Reply message cannot be empty.")

    email_status = "not_sent"
    email_error = None
    sandbox_restricted = False
    sent_at = None

    if payload.send_email:
        if not is_email_configured():
            email_status = "not_configured"
            email_error = "Resend API is not configured on the server; reply saved in database only."
        else:
            ok, status_code, detail = send_enquiry_reply_email_with_result(
                to_email=e.email,
                recipient_name=e.full_name,
                enquiry_uid=e.enquiry_uid,
                original_subject=e.subject,
                reply_text=reply_text,
            )
            if ok:
                email_status = "sent"
                sent_at = utc_now()
            else:
                email_status = "failed"
                if status_code == 403:
                    sandbox_restricted = True
                    email_error = SANDBOX_RESTRICTION_MESSAGE
                else:
                    email_error = detail or "Email delivery failed via Resend API; reply was saved in database."

    reply = EnquiryReply(
        enquiry_id=e.id,
        admin_user_id=admin.id,
        admin_name=admin.full_name or "Administrator",
        reply_message=reply_text,
        email_status=email_status,
        email_error=email_error,
        sent_at=sent_at,
    )
    db.add(reply)
    e.is_reviewed = True
    if e.status == "New":
        e.status = "In Progress"
    e.updated_at = utc_now()

    _log_admin(
        db,
        admin,
        "reply_enquiry",
        str(e.id),
        {"email_status": email_status, "enquiry_uid": e.enquiry_uid},
        get_client_ip(request),
    )
    db.commit()
    db.refresh(e)

    return {
        "email_status": email_status,
        "email_error": email_error,
        "sandbox_restricted": sandbox_restricted,
        "enquiry": _serialize_detail(e, db),
    }
