import json
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    ensure_utc,
    generate_secure_token,
    hash_password,
    hash_token,
    utc_now,
    verify_password,
)
from app.models.entities import (
    AIUsageRecord,
    ChatConversation,
    EmailVerificationToken,
    InterviewSession,
    ResumeAnalysis,
    SubscriptionHistory,
    SupportRequest,
    TextSummaryRecord,
    Transaction,
    User,
    UserActivitySession,
    UserNotification,
    UserProfile,
)
from app.services.email_service import (
    SANDBOX_RESTRICTION_MESSAGE,
    send_email_verification_link_with_result,
    send_password_changed_email,
)

router = APIRouter(prefix="/api/profile", tags=["Profile"])


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    mobile_number: Optional[str] = Field(None, max_length=32)
    job_title: Optional[str] = Field(None, max_length=120)
    bio: Optional[str] = Field(None, max_length=500)
    remove_mobile: bool = False


class EmailChangeRequest(BaseModel):
    new_email: EmailStr


class VerifyEmailChangeRequest(BaseModel):
    token: str = Field(..., min_length=10)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6, max_length=128)
    confirm_password: str = Field(..., min_length=6, max_length=128)


class DeletionRequest(BaseModel):
    reason: str = Field("", max_length=1000)


@router.get("")
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not profile:
        profile = UserProfile(user_id=user.id)
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return {
        "public_id": user.public_id,
        "full_name": user.full_name,
        "email": user.email,
        "mobile_number": profile.mobile_number,
        "job_title": profile.job_title,
        "bio": profile.bio,
        "avatar_url": profile.avatar_url,
        "onboarding_completed": profile.onboarding_completed,
        "has_password": bool(user.password_hash),
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


@router.put("")
def update_profile(payload: ProfileUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not profile:
        profile = UserProfile(user_id=user.id)
        db.add(profile)

    if payload.full_name is not None:
        cleaned = payload.full_name.strip()
        if len(cleaned) < 2:
            raise HTTPException(status_code=400, detail="Full name must be at least 2 characters.")
        user.full_name = cleaned

    if payload.remove_mobile:
        profile.mobile_number = None
    elif payload.mobile_number is not None:
        mobile = payload.mobile_number.strip()
        if mobile and not all(c.isdigit() or c in "+- ()" for c in mobile):
            raise HTTPException(status_code=400, detail="Invalid mobile number format.")
        profile.mobile_number = mobile or None

    if payload.job_title is not None:
        profile.job_title = payload.job_title.strip() or None
    if payload.bio is not None:
        profile.bio = payload.bio.strip() or None

    db.commit()
    return {
        "message": "Profile updated successfully.",
        "full_name": user.full_name,
        "mobile_number": profile.mobile_number,
        "job_title": profile.job_title,
        "bio": profile.bio,
    }


@router.post("/complete-onboarding")
def complete_onboarding(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not profile:
        profile = UserProfile(user_id=user.id, onboarding_completed=True)
        db.add(profile)
    else:
        profile.onboarding_completed = True
    db.commit()
    return {"message": "Onboarding completed."}


@router.post("/request-email-change")
def request_email_change(
    payload: EmailChangeRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    new_email = payload.new_email.strip().lower()
    if new_email == user.email.lower():
        raise HTTPException(status_code=400, detail="Please enter a different email address.")
    exists = db.query(User).filter(User.email == new_email).first()
    if exists:
        raise HTTPException(status_code=409, detail="That email address is already in use.")

    raw_token = generate_secure_token(32)
    expires = utc_now() + timedelta(minutes=settings.EMAIL_VERIFY_EXPIRE_MINUTES)
    db.add(
        EmailVerificationToken(
            user_id=user.id,
            new_email=new_email,
            token_hash=hash_token(raw_token),
            expires_at=expires,
        )
    )
    db.commit()

    verify_link = settings.build_frontend_url(
        "/verify-email",
        {"token": raw_token},
        request_origin=request.headers.get("origin"),
    )
    sent, status_code, _detail = send_email_verification_link_with_result(new_email, user.full_name, verify_link)
    if sent:
        msg = f"Verification link sent to {new_email}. Please click it to confirm your email change."
    elif status_code == 403:
        msg = f"Verification token created, but email was not delivered. {SANDBOX_RESTRICTION_MESSAGE}"
    else:
        msg = "Verification token created, but Resend email delivery could not send the email right now."
    return {
        "message": msg,
        "email_sent": sent,
    }


@router.post("/verify-email-change")
def verify_email_change(payload: VerifyEmailChangeRequest, db: Session = Depends(get_db)):
    token_hash = hash_token(payload.token)
    rec = (
        db.query(EmailVerificationToken)
        .filter(EmailVerificationToken.token_hash == token_hash, EmailVerificationToken.used_at.is_(None))
        .first()
    )
    if not rec or ensure_utc(rec.expires_at) <= utc_now():
        raise HTTPException(status_code=400, detail="Invalid or expired email verification link.")

    exists = db.query(User).filter(User.email == rec.new_email, User.id != rec.user_id).first()
    if exists:
        raise HTTPException(status_code=409, detail="This email address has already been registered.")

    user = db.query(User).filter(User.id == rec.user_id, User.is_deleted.is_(False)).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")

    user.email = rec.new_email
    rec.used_at = utc_now()
    db.add(
        UserNotification(
            user_id=user.id,
            category="security",
            title="Email Address Updated",
            message=f"Your account email address has been changed to {rec.new_email}.",
        )
    )
    db.commit()
    return {"message": "Email address verified and updated successfully.", "new_email": user.email}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.new_password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="New passwords do not match.")
    if user.password_hash and not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    user.password_hash = hash_password(payload.new_password)
    db.add(
        UserNotification(
            user_id=user.id,
            category="security",
            title="Password Changed",
            message="Your account password was successfully updated.",
        )
    )
    db.commit()
    send_password_changed_email(user.email, user.full_name)
    return {"message": "Password changed successfully."}


@router.get("/export-data")
def export_personal_data(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    data = {
        "exported_at": utc_now().isoformat(),
        "account": {
            "public_id": user.public_id,
            "full_name": user.full_name,
            "email": user.email,
            "created_at": user.created_at.isoformat() if user.created_at else None,
            "mobile_number": profile.mobile_number if profile else None,
            "job_title": profile.job_title if profile else None,
        },
        "subscription_history": [
            {
                "plan_name": h.plan_name,
                "event_type": h.event_type,
                "price_inr": h.price_inr,
                "starts_at": h.starts_at.isoformat() if h.starts_at else None,
                "expires_at": h.expires_at.isoformat() if h.expires_at else None,
            }
            for h in db.query(SubscriptionHistory).filter(SubscriptionHistory.user_id == user.id).all()
        ],
        "transactions": [
            {
                "transaction_uid": t.transaction_uid,
                "plan": t.plan_name_snapshot,
                "amount_inr": t.amount_inr,
                "method": t.payment_method,
                "status": t.status,
                "created_at": t.created_at.isoformat() if t.created_at else None,
            }
            for t in db.query(Transaction).filter(Transaction.user_id == user.id).all()
        ],
        "ai_usage_summary": db.query(AIUsageRecord).filter(AIUsageRecord.user_id == user.id).count(),
        "conversations_count": db.query(ChatConversation).filter(ChatConversation.user_id == user.id).count(),
        "resume_analyses_count": db.query(ResumeAnalysis).filter(ResumeAnalysis.user_id == user.id).count(),
        "summaries_count": db.query(TextSummaryRecord).filter(TextSummaryRecord.user_id == user.id).count(),
        "interview_sessions_count": db.query(InterviewSession).filter(InterviewSession.user_id == user.id).count(),
        "total_active_seconds": sum(
            a.active_seconds
            for a in db.query(UserActivitySession).filter(UserActivitySession.user_id == user.id).all()
        ),
    }
    return Response(
        content=json.dumps(data, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="skillora-data-{user.public_id}.json"'},
    )


@router.post("/delete-request")
def request_account_deletion(
    payload: DeletionRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.add(
        SupportRequest(
            user_id=user.id,
            name=user.full_name,
            email=user.email,
            subject="Account Deletion Request",
            message=payload.reason or "User requested permanent deletion of their Skillora account.",
            category="account_deletion",
            status="open",
        )
    )
    db.commit()
    return {"message": "Your account deletion request has been submitted for administrator review."}
