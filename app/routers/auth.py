"""Authentication: cookie sessions, roles, password change."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import COOKIE_NAME, COOKIE_SECURE, SESSION_HOURS
from ..database import get_db
from ..deps import get_current_user
from ..models import User
from ..schemas import ChangePasswordRequest, LoginRequest, LoginResponse, UserOut
from ..security import create_access_token, hash_password, verify_password
from ..utils import get_settings_row, write_audit

router = APIRouter(prefix="/api/auth", tags=["auth"])

# Very small in-process throttle to slow credential stuffing.
_FAILED: dict[str, list[datetime]] = {}
MAX_FAILURES = 8
WINDOW_SECONDS = 15 * 60


def _throttled(key: str) -> bool:
    now = datetime.now(timezone.utc)
    attempts = [a for a in _FAILED.get(key, []) if (now - a).total_seconds() < WINDOW_SECONDS]
    _FAILED[key] = attempts
    return len(attempts) >= MAX_FAILURES


def _record_failure(key: str) -> None:
    _FAILED.setdefault(key, []).append(datetime.now(timezone.utc))


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    client = request.client.host if request.client else "unknown"
    throttle_key = f"{client}:{username}"
    if _throttled(throttle_key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Please try again in a few minutes.",
        )

    user = db.scalars(select(User).where(User.username == username)).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        _record_failure(throttle_key)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid username or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated")

    secret = get_settings_row(db).session_secret
    token = create_access_token(user.id, user.username, user.role, secret)
    user.last_login_at = datetime.now(timezone.utc)
    write_audit(db, user, "login", "user", user.id, f"{user.role} signed in", request)
    db.commit()
    _FAILED.pop(throttle_key, None)

    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        max_age=SESSION_HOURS * 3600,
        path="/",
    )
    return LoginResponse(user=UserOut.model_validate(user), expires_in_hours=SESSION_HOURS)


@router.post("/logout")
def logout(response: Response, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    write_audit(db, user, "logout", "user", user.id, "signed out", request)
    db.commit()
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"message": "Signed out"}


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    if payload.current_password == payload.new_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="New password must be different")
    user.password_hash = hash_password(payload.new_password)
    write_audit(db, user, "change_password", "user", user.id, "password updated", request)
    db.commit()
    return {"message": "Password updated successfully"}
