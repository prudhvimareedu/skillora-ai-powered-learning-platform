import re
from datetime import timedelta
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import decode_access_token, utc_now
from app.models.entities import (
    AIUsageRecord,
    ContactEnquiry,
    FeatureRequest,
    PlatformSettings,
    SupportRequest,
    UploadedFile,
    User,
    UserNotification,
    UserSettings,
)
from app.services.file_service import read_stored_file_bytes

settings_router = APIRouter(prefix="/api/settings", tags=["Settings"])
notifications_router = APIRouter(prefix="/api/notifications", tags=["Notifications"])
support_router = APIRouter(prefix="/api/support", tags=["Support"])
history_router = APIRouter(prefix="/api/history", tags=["History"])
files_router = APIRouter(prefix="/api/files", tags=["Files"])


class UserSettingsUpdate(BaseModel):
    theme: Optional[str] = Field(None, pattern="^(dark|light)$")
    language: Optional[str] = Field(None, pattern="^(en|te)$")
    notifications_enabled: Optional[bool] = None
    in_app_notifications: Optional[bool] = None
    email_notifications: Optional[bool] = None
    font_size: Optional[str] = Field(None, pattern="^(small|medium|large)$")
    high_contrast: Optional[bool] = None
    reduced_motion: Optional[bool] = None


class ContactRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=10, max_length=4000)
    category: str = Field("contact", pattern="^(contact|bug|feedback)$")


class FeatureTitleRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=10, max_length=2000)
    category: str = Field("AI Tool", max_length=50)


@settings_router.get("")
def get_user_settings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = db.query(UserSettings).filter(UserSettings.user_id == user.id).first()
    if not s:
        s = UserSettings(user_id=user.id)
        db.add(s)
        db.commit()
        db.refresh(s)
    return {
        "theme": s.theme,
        "language": s.language,
        "notifications_enabled": s.notifications_enabled,
        "in_app_notifications": s.in_app_notifications,
        "email_notifications": s.email_notifications,
        "font_size": s.font_size,
        "high_contrast": s.high_contrast,
        "reduced_motion": s.reduced_motion,
    }


@settings_router.put("")
def update_user_settings(
    payload: UserSettingsUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = db.query(UserSettings).filter(UserSettings.user_id == user.id).first()
    if not s:
        s = UserSettings(user_id=user.id)
        db.add(s)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(s, field, value)
    db.commit()
    db.refresh(s)
    return {
        "message": "Preferences saved.",
        "settings": {
            "theme": s.theme,
            "language": s.language,
            "notifications_enabled": s.notifications_enabled,
            "in_app_notifications": s.in_app_notifications,
            "email_notifications": s.email_notifications,
            "font_size": s.font_size,
            "high_contrast": s.high_contrast,
            "reduced_motion": s.reduced_motion,
        },
    }


@notifications_router.get("")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(UserNotification)
        .filter(UserNotification.user_id == user.id)
        .order_by(UserNotification.created_at.desc())
        .limit(40)
        .all()
    )
    unread = sum(1 for n in items if not n.is_read)
    return {
        "unread_count": unread,
        "items": [
            {
                "id": n.id,
                "category": n.category,
                "title": n.title,
                "message": n.message,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in items
        ],
    }


@notifications_router.post("/{notification_id}/read")
def mark_read(notification_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = (
        db.query(UserNotification)
        .filter(UserNotification.id == notification_id, UserNotification.user_id == user.id)
        .first()
    )
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"message": "Marked as read."}


@notifications_router.post("/read-all")
def mark_all_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(UserNotification).filter(
        UserNotification.user_id == user.id,
        UserNotification.is_read.is_(False),
    ).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read."}


_PUBLIC_CONFIG_CACHE = {"value": None, "expires_at": 0.0}


def invalidate_public_config_cache() -> None:
    _PUBLIC_CONFIG_CACHE["value"] = None
    _PUBLIC_CONFIG_CACHE["expires_at"] = 0.0


@support_router.get("/public-config")
def get_public_platform_config(db: Session = Depends(get_db)):
    now = time.monotonic()
    if _PUBLIC_CONFIG_CACHE["value"] is not None and now < _PUBLIC_CONFIG_CACHE["expires_at"]:
        return _PUBLIC_CONFIG_CACHE["value"]
    ps = db.query(PlatformSettings).first()
    data = {
        "site_name": ps.site_name if ps else "Skillora",
        "tagline": ps.tagline if ps else "Learn. Improve. Achieve.",
        "logo_url": ps.logo_url if ps else None,
        "support_email": ps.support_email if ps else "prudhvimareedu89@gmail.com",
        "maintenance_mode": ps.maintenance_mode if ps else False,
        "maintenance_message": ps.maintenance_message if ps else "",
    }
    _PUBLIC_CONFIG_CACHE["value"] = data
    _PUBLIC_CONFIG_CACHE["expires_at"] = now + 30.0
    return data


@support_router.post("/contact")
def submit_contact(payload: ContactRequest, db: Session = Depends(get_db)):
    import secrets

    category_map = {
        "contact": "General Enquiry",
        "bug": "Technical Support",
        "feedback": "Feedback and Suggestions",
    }
    def _clean(val: str) -> str:
        return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", val or "").strip()

    clean_name = _clean(payload.name)
    clean_email = payload.email.strip().lower()
    clean_subject = _clean(payload.subject)
    clean_message = _clean(payload.message)

    cutoff = utc_now() - timedelta(seconds=60)
    dup = (
        db.query(ContactEnquiry)
        .filter(
            ContactEnquiry.email == clean_email,
            ContactEnquiry.subject == clean_subject,
            ContactEnquiry.created_at >= cutoff,
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=429,
            detail="A matching enquiry was just submitted. Please wait a moment before sending again.",
        )

    linked_user = db.query(User).filter(User.email == clean_email, User.is_deleted.is_(False)).first()

    req = SupportRequest(
        user_id=linked_user.id if linked_user else None,
        name=clean_name,
        email=clean_email,
        subject=clean_subject,
        message=clean_message,
        category=payload.category,
        status="open",
    )
    db.add(req)

    # Mirror directly into contact_enquiries so ALL Contact/Support submissions appear in Admin -> Enquiries
    enquiry_uid = f"ENQ-{utc_now().strftime('%y%m%d')}-{secrets.token_hex(3).upper()}"
    enq = ContactEnquiry(
        enquiry_uid=enquiry_uid,
        user_id=linked_user.id if linked_user else None,
        full_name=clean_name,
        email=clean_email,
        subject=clean_subject,
        category=category_map.get(payload.category, "General Enquiry"),
        message=clean_message,
        status="New",
        priority="Medium",
        is_reviewed=False,
        admin_notes="",
    )
    db.add(enq)
    db.commit()
    db.refresh(req)
    db.refresh(enq)
    return {
        "id": req.id,
        "enquiry_uid": enq.enquiry_uid,
        "message": f"Your enquiry ({enq.enquiry_uid}) has been received and sent to our team.",
    }


@support_router.post("/feature-request")
def submit_feature_request(
    payload: FeatureTitleRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fr = FeatureRequest(
        user_id=user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category.strip(),
        status="submitted",
    )
    db.add(fr)
    db.commit()
    db.refresh(fr)
    return {"id": fr.id, "message": "Thank you! Your suggestion has been submitted."}


@support_router.get("/my-requests")
def list_my_requests(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    features = (
        db.query(FeatureRequest)
        .filter(FeatureRequest.user_id == user.id)
        .order_by(FeatureRequest.created_at.desc())
        .all()
    )
    supports = (
        db.query(SupportRequest)
        .filter(SupportRequest.email == user.email)
        .order_by(SupportRequest.created_at.desc())
        .all()
    )
    return {
        "feature_requests": [
            {
                "id": f.id,
                "title": f.title,
                "category": f.category,
                "status": f.status,
                "created_at": f.created_at.isoformat(),
            }
            for f in features
        ],
        "support_requests": [
            {
                "id": s.id,
                "subject": s.subject,
                "category": s.category,
                "status": s.status,
                "created_at": s.created_at.isoformat(),
            }
            for s in supports
        ],
    }


@history_router.get("/activity")
def get_usage_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    records = (
        db.query(AIUsageRecord)
        .filter(AIUsageRecord.user_id == user.id)
        .order_by(AIUsageRecord.created_at.desc())
        .limit(100)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "tool_name": r.tool_name,
                "plan_code": r.plan_code_snapshot,
                "status": r.status,
                "tokens_used": r.tokens_used,
                "usage_date": r.usage_date.isoformat(),
                "created_at": r.created_at.isoformat(),
            }
            for r in records
        ]
    }


@files_router.get("/{file_id}")
def download_own_file(file_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    # Strict ownership enforcement (even admins cannot access private user uploads)
    rec = db.query(UploadedFile).filter(UploadedFile.id == file_id, UploadedFile.user_id == user.id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="File not found.")
    data = read_stored_file_bytes(rec)
    return Response(
        content=data,
        media_type=rec.mime_type,
        headers={"Content-Disposition": f'attachment; filename="{rec.original_filename}"'},
    )
