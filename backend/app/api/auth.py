import secrets
from datetime import timedelta
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.api.deps import get_client_ip, get_current_user_and_session
from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    ensure_utc,
    generate_secure_token,
    hash_password,
    hash_token,
    utc_now,
    verify_password,
)
from app.models.entities import (
    AdminActivityLog,
    AuthSession,
    LoginAttempt,
    PasswordResetToken,
    PlatformSettings,
    Role,
    User,
    UserNotification,
    UserProfile,
    UserSettings,
)
from app.services.email_service import (
    SANDBOX_RESTRICTION_MESSAGE,
    get_sandbox_test_email,
    is_email_configured,
    is_resend_sandbox_mode,
    send_password_changed_email,
    send_password_reset_email_with_result,
)
from app.services.subscription_service import assign_free_subscription, sync_user_subscription

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    remember_me: bool = False


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=6, max_length=128)
    confirm_password: str = Field(..., min_length=6, max_length=128)


class GoogleCallbackRequest(BaseModel):
    code: str = Field(..., min_length=1)
    redirect_uri: Optional[str] = None
    remember_me: bool = True


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = None


def _get_role_name(db: Session, role_id: int) -> str:
    role = db.query(Role).filter(Role.id == role_id).first()
    return role.name if role else "user"


def _check_login_lockout(db: Session, email: str, ip: str) -> None:
    attempt = (
        db.query(LoginAttempt)
        .filter(LoginAttempt.identifier == email, LoginAttempt.ip_address == ip)
        .first()
    )
    if attempt and attempt.locked_until:
        locked_until = ensure_utc(attempt.locked_until)
        if locked_until > utc_now():
            remaining_min = max(1, int((locked_until - utc_now()).total_seconds() // 60) + 1)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed login attempts. Try again in {remaining_min} minute(s).",
            )


def _record_failed_login(db: Session, email: str, ip: str) -> None:
    now = utc_now()
    attempt = (
        db.query(LoginAttempt)
        .filter(LoginAttempt.identifier == email, LoginAttempt.ip_address == ip)
        .first()
    )
    if not attempt:
        attempt = LoginAttempt(identifier=email, ip_address=ip, failed_count=1, last_attempt_at=now)
        db.add(attempt)
    else:
        if attempt.locked_until and ensure_utc(attempt.locked_until) <= now:
            attempt.failed_count = 1
            attempt.locked_until = None
        else:
            attempt.failed_count += 1
        attempt.last_attempt_at = now
        if attempt.failed_count >= settings.LOGIN_MAX_ATTEMPTS:
            attempt.locked_until = now + timedelta(minutes=settings.LOGIN_LOCKOUT_MINUTES)
    db.commit()


def _clear_failed_logins(db: Session, email: str, ip: str) -> None:
    attempt = (
        db.query(LoginAttempt)
        .filter(LoginAttempt.identifier == email, LoginAttempt.ip_address == ip)
        .first()
    )
    if attempt:
        db.delete(attempt)
        db.commit()


def _serialize_user(db: Session, user: User) -> dict:
    role_name = _get_role_name(db, user.role_id)
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    user_settings = db.query(UserSettings).filter(UserSettings.user_id == user.id).first()
    sub = sync_user_subscription(db, user.id) if role_name == "user" else None
    return {
        "id": user.id,
        "public_id": user.public_id,
        "full_name": user.full_name,
        "email": user.email,
        "role": role_name,
        "status": user.status,
        "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "profile": {
            "mobile_number": profile.mobile_number if profile else None,
            "job_title": profile.job_title if profile else None,
            "bio": profile.bio if profile else None,
            "avatar_url": profile.avatar_url if profile else None,
            "onboarding_completed": profile.onboarding_completed if profile else False,
        },
        "settings": {
            "theme": user_settings.theme if user_settings else "light",
            "language": user_settings.language if user_settings else "en",
            "notifications_enabled": user_settings.notifications_enabled if user_settings else True,
            "in_app_notifications": user_settings.in_app_notifications if user_settings else True,
            "email_notifications": user_settings.email_notifications if user_settings else True,
            "font_size": user_settings.font_size if user_settings else "medium",
            "high_contrast": user_settings.high_contrast if user_settings else False,
            "reduced_motion": user_settings.reduced_motion if user_settings else False,
        },
        "subscription": (
            {
                "plan_code": sub.plan_code_snapshot,
                "plan_name": sub.plan_name_snapshot,
                "price_inr": sub.price_inr_snapshot,
                "status": sub.status,
                "starts_at": sub.starts_at.isoformat() if sub.starts_at else None,
                "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
            }
            if sub
            else None
        ),
    }


def _issue_session(db: Session, response: Response, user: User, request: Request, remember_me: bool) -> dict:
    role_name = _get_role_name(db, user.role_id)
    now = utc_now()
    refresh_raw = generate_secure_token(48)
    refresh_days = settings.REMEMBER_ME_REFRESH_DAYS if remember_me else settings.REFRESH_TOKEN_EXPIRE_DAYS
    expires_at = now + timedelta(days=refresh_days)

    auth_session = AuthSession(
        user_id=user.id,
        refresh_token_hash=hash_token(refresh_raw),
        remember_me=remember_me,
        user_agent=(request.headers.get("user-agent") or "")[:300],
        ip_address=get_client_ip(request),
        expires_at=expires_at,
        last_used_at=now,
    )
    db.add(auth_session)
    user.last_login_at = now
    db.commit()
    db.refresh(auth_session)

    access_token = create_access_token(
        subject=str(user.id),
        role=role_name,
        session_id=auth_session.id,
    )

    response.set_cookie(
        key="skillora_access_token",
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    response.set_cookie(
        key="skillora_refresh_token",
        value=refresh_raw,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=refresh_days * 86400,
        path="/api/auth",
    )

    return {
        "access_token": access_token,
        "refresh_token": refresh_raw,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": _serialize_user(db, user),
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if len(payload.full_name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Full name must be at least 2 characters.")

    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email address already exists.")

    user_role = db.query(Role).filter(Role.name == "user").first()
    user = User(
        public_id=f"USR-{secrets.token_hex(4).upper()}",
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role_id=user_role.id,
        status="active",
        is_deleted=False,
    )
    db.add(user)
    db.flush()

    db.add(UserProfile(user_id=user.id, onboarding_completed=False))
    db.add(UserSettings(user_id=user.id, theme="light", language="en"))
    assign_free_subscription(db, user.id, event_type="initial_free", notes="Assigned on registration")
    db.add(
        UserNotification(
            user_id=user.id,
            category="welcome",
            title="Welcome to Skillora!",
            message="Your Free plan is active. Explore AI Chat, Resume Analyzer, Text Summarizer, and Interview Preparation.",
        )
    )
    db.commit()
    db.refresh(user)
    return _issue_session(db, response, user, request, remember_me=False)


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    ip = get_client_ip(request)
    _check_login_lockout(db, email, ip)

    user = db.query(User).filter(User.email == email, User.is_deleted.is_(False)).first()
    if not user or not verify_password(payload.password, user.password_hash or ""):
        _record_failed_login(db, email, ip)
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    role_name = _get_role_name(db, user.role_id)
    if role_name == "admin":
        raise HTTPException(status_code=403, detail="Please sign in through the dedicated Administrator Login page.")

    if user.status == "blocked":
        raise HTTPException(status_code=403, detail="Your account has been blocked. Contact support for help.")

    ps = db.query(PlatformSettings).first()
    if ps and ps.maintenance_mode:
        raise HTTPException(
            status_code=503,
            detail=ps.maintenance_message or "Skillora is undergoing maintenance. Please try again later.",
        )

    _clear_failed_logins(db, email, ip)
    return _issue_session(db, response, user, request, remember_me=payload.remember_me)


@router.post("/admin/login")
def admin_login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    ip = get_client_ip(request)
    _check_login_lockout(db, email, ip)

    user = db.query(User).filter(User.email == email, User.is_deleted.is_(False)).first()
    if not user or not verify_password(payload.password, user.password_hash or ""):
        _record_failed_login(db, email, ip)
        raise HTTPException(status_code=401, detail="Invalid administrator credentials.")

    role_name = _get_role_name(db, user.role_id)
    if role_name != "admin":
        _record_failed_login(db, email, ip)
        raise HTTPException(status_code=403, detail="Access denied. Administrator role required.")

    if user.status == "blocked":
        raise HTTPException(status_code=403, detail="Administrator account is disabled.")

    _clear_failed_logins(db, email, ip)
    db.add(
        AdminActivityLog(
            admin_user_id=user.id,
            action="admin_login",
            target_type="auth",
            target_id=str(user.id),
            ip_address=ip,
        )
    )
    db.commit()
    return _issue_session(db, response, user, request, remember_me=payload.remember_me)


@router.post("/refresh")
def refresh_session(payload: RefreshRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    raw_refresh = payload.refresh_token or request.cookies.get("skillora_refresh_token")
    if not raw_refresh:
        raise HTTPException(status_code=401, detail="Refresh token missing.")

    token_hash = hash_token(raw_refresh)
    auth_session = (
        db.query(AuthSession)
        .filter(AuthSession.refresh_token_hash == token_hash, AuthSession.revoked_at.is_(None))
        .first()
    )
    if not auth_session or ensure_utc(auth_session.expires_at) <= utc_now():
        raise HTTPException(status_code=401, detail="Refresh session expired or revoked.")

    user = db.query(User).filter(User.id == auth_session.user_id, User.is_deleted.is_(False)).first()
    if not user or user.status == "blocked":
        raise HTTPException(status_code=401, detail="Account unavailable.")

    # Rotate refresh token
    new_refresh = generate_secure_token(48)
    auth_session.refresh_token_hash = hash_token(new_refresh)
    auth_session.last_used_at = utc_now()
    refresh_days = settings.REMEMBER_ME_REFRESH_DAYS if auth_session.remember_me else settings.REFRESH_TOKEN_EXPIRE_DAYS
    auth_session.expires_at = utc_now() + timedelta(days=refresh_days)
    db.commit()

    role_name = _get_role_name(db, user.role_id)
    access_token = create_access_token(subject=str(user.id), role=role_name, session_id=auth_session.id)

    response.set_cookie(
        key="skillora_access_token",
        value=access_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )
    response.set_cookie(
        key="skillora_refresh_token",
        value=new_refresh,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        max_age=refresh_days * 86400,
        path="/api/auth",
    )
    return {
        "access_token": access_token,
        "refresh_token": new_refresh,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": _serialize_user(db, user),
    }


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(
        "skillora_access_token",
        path="/",
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )
    response.delete_cookie(
        "skillora_refresh_token",
        path="/api/auth",
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


@router.post("/logout")
def logout(response: Response, ctx=Depends(get_current_user_and_session), db: Session = Depends(get_db)):
    _user, auth_session = ctx
    auth_session.revoked_at = utc_now()
    db.commit()
    _clear_auth_cookies(response)
    return {"message": "Logged out successfully."}


@router.post("/logout-all")
def logout_all(response: Response, ctx=Depends(get_current_user_and_session), db: Session = Depends(get_db)):
    user, _auth_session = ctx
    now = utc_now()
    db.query(AuthSession).filter(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).update(
        {"revoked_at": now}
    )
    db.commit()
    _clear_auth_cookies(response)
    return {"message": "All sessions have been revoked."}


@router.get("/me")
def get_me(ctx=Depends(get_current_user_and_session), db: Session = Depends(get_db)):
    user, _ = ctx
    return _serialize_user(db, user)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    if not is_email_configured():
        raise HTTPException(
            status_code=503,
            detail="Password reset email delivery is not configured on the server. Please contact the administrator.",
        )

    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email, User.is_deleted.is_(False)).first()
    if user:
        raw_token = generate_secure_token(32)
        expires_at = utc_now() + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES)
        token_rec = PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=expires_at,
        )
        db.add(token_rec)
        db.commit()
        reset_link = settings.build_frontend_url(
            "/reset-password",
            {"token": raw_token},
            request_origin=request.headers.get("origin"),
        )
        delivered, status_code, _detail = send_password_reset_email_with_result(user.email, user.full_name, reset_link)
        if not delivered:
            # Remove undelivered token so stale links cannot remain active and never falsely report sent
            db.delete(token_rec)
            db.commit()
            if status_code == 403:
                raise HTTPException(status_code=503, detail=SANDBOX_RESTRICTION_MESSAGE)
            raise HTTPException(
                status_code=502,
                detail="We could not send the password reset email right now. Please try again later or contact support.",
            )
    elif is_resend_sandbox_mode() and email != get_sandbox_test_email():
        # Match sandbox HTTP 403 outcome for unregistered external emails to prevent account enumeration
        raise HTTPException(status_code=503, detail=SANDBOX_RESTRICTION_MESSAGE)

    # Generic response prevents email enumeration when delivery is operational
    return {
        "message": "If an account exists for that email address, a password reset link has been sent."
    }


@router.get("/reset-password/validate")
def validate_reset_password_token(token: str = "", db: Session = Depends(get_db)):
    clean_token = token.strip()
    if len(clean_token) < 10:
        return {
            "valid": False,
            "message": "This password reset link is missing or incomplete. Please request a new one.",
        }

    token_hash = hash_token(clean_token)
    reset_rec = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash, PasswordResetToken.used_at.is_(None))
        .first()
    )
    if not reset_rec or ensure_utc(reset_rec.expires_at) <= utc_now():
        return {
            "valid": False,
            "message": "This password reset link is invalid, expired, or has already been used.",
        }

    user = db.query(User).filter(User.id == reset_rec.user_id, User.is_deleted.is_(False)).first()
    if not user:
        return {
            "valid": False,
            "message": "This password reset link is invalid, expired, or has already been used.",
        }

    return {"valid": True, "message": "Token is valid."}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    if payload.new_password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    clean_token = payload.token.strip()
    if len(clean_token) < 10:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset link.")

    token_hash = hash_token(clean_token)
    reset_rec = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash, PasswordResetToken.used_at.is_(None))
        .first()
    )
    if not reset_rec or ensure_utc(reset_rec.expires_at) <= utc_now():
        raise HTTPException(status_code=400, detail="Invalid or expired password reset link.")

    user = db.query(User).filter(User.id == reset_rec.user_id, User.is_deleted.is_(False)).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid password reset request.")

    now = utc_now()
    user.password_hash = hash_password(payload.new_password)
    reset_rec.used_at = now
    # Invalidate other open tokens, active sessions, and any failed-login lockouts
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).update({"used_at": now})
    db.query(AuthSession).filter(
        AuthSession.user_id == user.id,
        AuthSession.revoked_at.is_(None),
    ).update({"revoked_at": now})
    db.query(LoginAttempt).filter(
        LoginAttempt.identifier == user.email.lower()
    ).delete(synchronize_session=False)
    db.commit()

    send_password_changed_email(user.email, user.full_name)
    return {"message": "Password reset successfully. You can now log in with your new password."}


@router.get("/google/url")
def google_oauth_url():
    missing = []
    if not (settings.GOOGLE_CLIENT_ID or "").strip():
        missing.append("GOOGLE_CLIENT_ID")
    if not (settings.GOOGLE_CLIENT_SECRET or "").strip():
        missing.append("GOOGLE_CLIENT_SECRET")
    if not (settings.GOOGLE_REDIRECT_URI or "").strip():
        missing.append("GOOGLE_REDIRECT_URI")
    if missing:
        return {
            "configured": False,
            "url": None,
            "missing": missing,
            "message": f"Google OAuth is not configured on the server. Missing: {', '.join(missing)}.",
        }
    state = secrets.token_urlsafe(24)
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID.strip(),
        "redirect_uri": settings.GOOGLE_REDIRECT_URI.strip(),
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "offline",
        "prompt": "select_account",
        "state": state,
    }
    return {
        "configured": True,
        "state": state,
        "url": f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}",
    }


@router.post("/google/callback")
async def google_oauth_callback(
    payload: GoogleCallbackRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured on the server.")

    redirect_uri = (payload.redirect_uri or settings.GOOGLE_REDIRECT_URI).strip()
    allowed_redirects = {settings.GOOGLE_REDIRECT_URI.strip()}
    for origin in settings.cors_origins_list:
        clean_origin = origin.strip().rstrip("/")
        if clean_origin:
            allowed_redirects.add(f"{clean_origin}/auth/google/callback")
    if redirect_uri not in allowed_redirects:
        raise HTTPException(status_code=400, detail="Invalid Google OAuth redirect URI.")
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            token_resp = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": payload.code,
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            if token_resp.status_code != 200:
                raise HTTPException(status_code=400, detail="Google authorization failed. Please try again.")
            token_data = token_resp.json()
            id_token = token_data.get("id_token")
            if not id_token:
                raise HTTPException(status_code=400, detail="Missing Google identity token.")

            info_resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": id_token},
            )
            if info_resp.status_code != 200:
                raise HTTPException(status_code=400, detail="Could not verify Google identity token.")
            info = info_resp.json()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Google OAuth communication error: {exc}") from exc

    if info.get("aud") != settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=400, detail="Google token audience mismatch.")
    if info.get("iss") and info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(status_code=400, detail="Invalid Google token issuer.")
    if str(info.get("email_verified")).lower() not in ("true", "1"):
        raise HTTPException(status_code=400, detail="Google email address is not verified.")

    email = (info.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=400, detail="Google account did not return an email address.")
    google_sub = info.get("sub")
    full_name = (info.get("name") or email.split("@")[0]).strip()
    avatar_url = info.get("picture")

    user = db.query(User).filter(User.google_sub == google_sub, User.is_deleted.is_(False)).first()
    if not user:
        user = db.query(User).filter(User.email == email, User.is_deleted.is_(False)).first()
        if user:
            role_name = _get_role_name(db, user.role_id)
            if role_name == "admin":
                raise HTTPException(status_code=403, detail="Administrators must sign in with email and password.")
            user.google_sub = google_sub
            db.commit()
        else:
            user_role = db.query(Role).filter(Role.name == "user").first()
            user = User(
                public_id=f"USR-{secrets.token_hex(4).upper()}",
                full_name=full_name,
                email=email,
                password_hash=None,
                google_sub=google_sub,
                role_id=user_role.id,
                status="active",
                is_deleted=False,
            )
            db.add(user)
            db.flush()
            db.add(UserProfile(user_id=user.id, avatar_url=avatar_url, onboarding_completed=False))
            db.add(UserSettings(user_id=user.id, theme="light", language="en"))
            assign_free_subscription(db, user.id, event_type="initial_free", notes="Assigned on Google registration")
            db.commit()
            db.refresh(user)

    if user.status == "blocked":
        raise HTTPException(status_code=403, detail="Your account has been blocked.")

    return _issue_session(db, response, user, request, remember_me=payload.remember_me)
