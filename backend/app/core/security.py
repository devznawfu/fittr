import os
import secrets
import hashlib
import time
from datetime import datetime, timezone, timedelta
from typing import Optional, Tuple, Dict, Any
import jwt
from flask import current_app, Request, Response

try:
    import bcrypt
    HAS_BCRYPT = True
except ImportError:
    HAS_BCRYPT = False

def hash_password(password: str) -> str:
    """Hashes a password securely using bcrypt or salted pbkdf2 fallback."""
    if HAS_BCRYPT:
        salt = bcrypt.gensalt(rounds=12)
        return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")
    else:
        salt = secrets.token_hex(16)
        h = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 200000)
        return f"pbkdf2${salt}${h.hex()}"

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plain text password against a stored hash."""
    if not hashed_password:
        return False
    try:
        if hashed_password.startswith("$2b$") or hashed_password.startswith("$2a$"):
            if HAS_BCRYPT:
                return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
            return False
        elif hashed_password.startswith("pbkdf2$"):
            parts = hashed_password.split("$")
            if len(parts) == 3:
                salt, stored_hash = parts[1], parts[2]
                computed = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), 200000)
                return secrets.compare_digest(computed.hex(), stored_hash)
            return False
    except Exception:
        return False
    return False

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

def create_refresh_token(user_id: str, expires_delta: Optional[timedelta] = None) -> str:
    """Generates a long-lived (~7 day) JWT refresh token."""
    now = datetime.now(timezone.utc)
    expires = now + (expires_delta or current_app.config["JWT_REFRESH_TOKEN_EXPIRES"])
    payload = {
        "sub": user_id,
        "type": "refresh",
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

# OAuth State CSRF Protection
OAUTH_STATE_SECRET = secrets.token_hex(32)

def _get_oauth_state_secret() -> str:
    try:
        return current_app.config.get("SECRET_KEY") or OAUTH_STATE_SECRET
    except RuntimeError:
        return OAUTH_STATE_SECRET

def generate_oauth_state() -> str:
    """Generates a signed, timestamped state token for OAuth CSRF protection."""
    timestamp = str(int(time.time()))
    nonce = secrets.token_hex(16)
    raw = f"{timestamp}:{nonce}"
    secret = _get_oauth_state_secret()
    signature = hashlib.sha256(f"{raw}:{secret}".encode("utf-8")).hexdigest()[:24]
    return f"{raw}:{signature}"

def verify_oauth_state(state: str, max_age_seconds: int = 600) -> bool:
    """Verifies that an OAuth state token is untampered and unexpired."""
    try:
        parts = state.split(":")
        if len(parts) != 3:
            return False
        timestamp_str, nonce, signature = parts
        timestamp = int(timestamp_str)
        if time.time() - timestamp > max_age_seconds:
            return False
        secret = _get_oauth_state_secret()
        expected_sig = hashlib.sha256(f"{timestamp_str}:{nonce}:{secret}".encode("utf-8")).hexdigest()[:24]
        return secrets.compare_digest(signature, expected_sig)
    except Exception:
        return False

