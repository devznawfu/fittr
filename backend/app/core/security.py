import os
import hmac
import secrets
import hashlib
import time
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any
import jwt
from flask import current_app, Response

def create_access_token(user_id: str, email: str, expires_delta: Optional[timedelta] = None) -> str:
    """Generates a short-lived (~15 min) JWT access token."""
    now = datetime.now(timezone.utc)
    expires = now + (expires_delta or current_app.config["JWT_ACCESS_TOKEN_EXPIRES"])
    payload = {
        "sub": user_id,
        "email": email,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
        "jti": secrets.token_hex(16),
    }
    return jwt.encode(payload, current_app.config["JWT_SECRET_KEY"], algorithm="HS256")

def create_refresh_token(user_id: str, expires_delta: Optional[timedelta] = None, version: int = 0) -> str:
    """Generates a long-lived (~7 day) JWT refresh token. `version` is the
    user's token_version: sign-out bumps it, which revokes every older token."""
    now = datetime.now(timezone.utc)
    expires = now + (expires_delta or current_app.config["JWT_REFRESH_TOKEN_EXPIRES"])
    payload = {
        "sub": user_id,
        "type": "refresh",
        "ver": int(version or 0),
        "iat": int(now.timestamp()),
        "exp": int(expires.timestamp()),
        "jti": secrets.token_hex(16),
    }
    return jwt.encode(payload, current_app.config["JWT_SECRET_KEY"], algorithm="HS256")

def decode_token(token: str, expected_type: str = "access") -> Optional[Dict[str, Any]]:
    """Decodes and validates a JWT token."""
    try:
        payload = jwt.decode(
            token,
            current_app.config["JWT_SECRET_KEY"],
            algorithms=["HS256"]
        )
        if payload.get("type") != expected_type:
            return None
        return payload
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None

def set_refresh_cookie(response: Response, refresh_token: str) -> None:
    """Stores the refresh token in an HttpOnly, Secure, SameSite cookie."""
    max_age = int(current_app.config["JWT_REFRESH_TOKEN_EXPIRES"].total_seconds())
    is_production = os.getenv("FLASK_ENV") == "production"
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        max_age=max_age,
        httponly=True,
        secure=is_production,  # Secure in production HTTPS
        samesite="Lax",
        path="/api/auth",
    )

def clear_refresh_cookie(response: Response) -> None:
    """Clears the refresh token cookie upon logout."""
    response.set_cookie(
        key="refresh_token",
        value="",
        max_age=0,
        httponly=True,
        samesite="Lax",
        path="/api/auth",
    )

# OAuth state: anti-CSRF token, HMAC-SHA256 signed, valid for 10 minutes.
OAUTH_STATE_SECRET = secrets.token_hex(32)

def _get_oauth_state_secret() -> str:
    try:
        return current_app.config.get("SECRET_KEY") or OAUTH_STATE_SECRET
    except RuntimeError:
        return OAUTH_STATE_SECRET

def _sign_state(raw: str) -> str:
    secret = _get_oauth_state_secret().encode("utf-8")
    return hmac.new(secret, raw.encode("utf-8"), hashlib.sha256).hexdigest()

def generate_oauth_state() -> str:
    """Generates a signed, timestamped state token: '<unix_ts>:<nonce>:<hmac>'."""
    raw = f"{int(time.time())}:{secrets.token_hex(16)}"
    return f"{raw}:{_sign_state(raw)}"

def verify_oauth_state(state: str, max_age_seconds: int = 600) -> bool:
    """True only if the state's HMAC matches and it is under max_age_seconds old."""
    try:
        timestamp_str, nonce, signature = state.split(":")
        age = time.time() - int(timestamp_str)
        if age < 0 or age > max_age_seconds:
            return False
        return hmac.compare_digest(signature, _sign_state(f"{timestamp_str}:{nonce}"))
    except (ValueError, AttributeError):
        return False


# Login CSRF: the signed state alone proves we issued it, not that *this*
# browser started the sign-in. /google also puts the state's nonce in a
# short-lived httpOnly cookie; the callback only accepts a state whose nonce
# matches that cookie, so an attacker can't finish their own sign-in in a
# victim's browser (and collect the victim's uploads in their account).
OAUTH_NONCE_COOKIE = "oauth_nonce"


def state_nonce(state: str) -> str:
    try:
        return state.split(":")[1]
    except (AttributeError, IndexError):
        return ""


def set_oauth_nonce_cookie(response: Response, state: str) -> None:
    response.set_cookie(
        key=OAUTH_NONCE_COOKIE,
        value=state_nonce(state),
        max_age=600,
        httponly=True,
        secure=os.getenv("FLASK_ENV") == "production",
        samesite="Lax",
        path="/api/auth",
    )


def clear_oauth_nonce_cookie(response: Response) -> None:
    response.set_cookie(key=OAUTH_NONCE_COOKIE, value="", max_age=0, httponly=True, samesite="Lax", path="/api/auth")


def state_belongs_to_browser(state: str, cookie_nonce: Optional[str]) -> bool:
    nonce = state_nonce(state)
    return bool(nonce and cookie_nonce) and hmac.compare_digest(nonce, cookie_nonce)
