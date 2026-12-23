from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_access_token, ensure_utc, utc_now
from app.models.entities import AuthSession, PlatformSettings, Role, User

bearer_scheme = HTTPBearer(auto_error=False)


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


def get_current_user_and_session(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    token = None
    if credentials and credentials.scheme.lower() == "bearer":
        token = credentials.credentials
    else:
        token = request.cookies.get("skillora_access_token")

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
        )

    try:
        user_id = int(payload["sub"])
        session_id = int(payload["sid"])
    except (KeyError, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication token.",
        )

    row = (
        db.query(AuthSession, User, Role.name)
        .join(User, User.id == AuthSession.user_id)
        .join(Role, Role.id == User.role_id)
        .filter(
            AuthSession.id == session_id,
            AuthSession.user_id == user_id,
            AuthSession.revoked_at.is_(None),
        )
        .first()
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or revoked. Please log in again.",
        )
    auth_session, user, role_name = row
    if ensure_utc(auth_session.expires_at) <= utc_now():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or revoked. Please log in again.",
        )

    if user.is_deleted:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found.")
    if user.status == "blocked":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your account has been blocked by an administrator.")

    # Cache resolved role name on request-scoped User instance to skip duplicate Role queries
    user._resolved_role_name = role_name
    return user, auth_session


def get_current_user(ctx=Depends(get_current_user_and_session), db: Session = Depends(get_db)) -> User:
    user, _ = ctx
    role_name = getattr(user, "_resolved_role_name", None)
    if role_name is None:
        role = db.query(Role.name).filter(Role.id == user.role_id).first()
        role_name = role[0] if role else None
    if role_name != "admin":
        ps = db.query(PlatformSettings).first()
        if ps and ps.maintenance_mode:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=ps.maintenance_message or "Skillora is currently in maintenance mode.",
            )
    return user


def get_current_admin(ctx=Depends(get_current_user_and_session), db: Session = Depends(get_db)) -> User:
    user, _ = ctx
    role_name = getattr(user, "_resolved_role_name", None)
    if role_name is None:
        role = db.query(Role.name).filter(Role.id == user.role_id).first()
        role_name = role[0] if role else None
    if role_name != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required.",
        )
    return user
