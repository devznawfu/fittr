import time
import io
import logging
import threading
from functools import wraps
from typing import Optional, Callable, Type
from flask import request, jsonify, g, current_app, Response
from werkzeug.exceptions import HTTPException
from pydantic import BaseModel, ValidationError
from PIL import Image

from app.core.security import decode_token
from app.models.user import User

logger = logging.getLogger("fittr.audit")

def jwt_required(f: Callable) -> Callable:
    """
    Validates JWT Bearer tokens and attaches current user to request context (g.current_user, g.user_id).
    Prevents IDOR by establishing trusted identity on context.
    """
    @wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({
                "error": {
                    "code": "UNAUTHORIZED",
                    "message": "Missing or malformed Authorization header. Expected 'Bearer <token>'."
                }
            }), 401

        token = auth_header.split(" ", 1)[1].strip()
        payload = decode_token(token, expected_type="access")
        if not payload:
            return jsonify({
                "error": {
                    "code": "INVALID_TOKEN",
                    "message": "Token is invalid, malformed, or expired."
                }
            }), 401

        user_id = payload.get("sub")
        if not user_id:
            return jsonify({
                "error": {
                    "code": "UNAUTHORIZED",
                    "message": "User identifier not present in token."
                }
            }), 401

        from app.models.base import db
        user = db.session.get(User, user_id)
        if not user:
            return jsonify({
                "error": {
                    "code": "USER_NOT_FOUND",
                    "message": "User associated with this token no longer exists."
                }
            }), 401

        g.user_id = user_id
        g.current_user = user
        if over_default_limit(user_id):
            return jsonify(TOO_MANY), 429
        return f(*args, **kwargs)

    return decorated

def validate_request(schema_cls: Type[BaseModel]):
    """
    Pydantic schema validation decorator.
    Validates JSON request body and supplies validated model instance into route kwargs as 'validated_data'.
    """
    def decorator(f: Callable) -> Callable:
        @wraps(f)
        def decorated(*args, **kwargs):
            raw_data = request.get_json(silent=True) or {}
            try:
                validated = schema_cls(**raw_data)
                kwargs["validated_data"] = validated
                return f(*args, **kwargs)
            except ValidationError as e:
                return jsonify({
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": "Request payload failed schema validation.",
                        "details": e.errors(include_url=False, include_context=False)
                    }
                }), 400  # CLAUDE.md section 6: 400 = validation
        return decorated
    return decorator

class InMemoryRateLimiter:
    """
    Sliding window rate limiter per-IP and per-user, for one API process
    (gunicorn runs 1 process x 8 threads, so a lock keeps the counts right).
    Keys idle for longer than an hour are forgotten, so memory stays bounded.
    """
    SWEEP_EVERY = 1000   # calls between sweeps of idle keys
    IDLE_SECONDS = 3600

    def __init__(self):
        self._records = {}  # key -> list of timestamps
        self._lock = threading.Lock()
        self._calls = 0

    def is_allowed(self, key: str, max_requests: int, window_seconds: int = 60) -> bool:
        now = time.time()
        window_start = now - window_seconds
        with self._lock:
            self._calls += 1
            if self._calls % self.SWEEP_EVERY == 0:
                idle = now - self.IDLE_SECONDS
                for stale in [k for k, ts in self._records.items() if not ts or ts[-1] < idle]:
                    del self._records[stale]
            records = [t for t in self._records.get(key, []) if t > window_start]
            if len(records) >= max_requests:
                self._records[key] = records
                return False
            records.append(now)
            self._records[key] = records
            return True

    def size(self) -> int:
        return len(self._records)

rate_limiter = InMemoryRateLimiter()

_PERIODS = {"second": 1, "minute": 60, "hour": 3600}


def parse_limit(text: str, fallback=(300, 60)):
    """'300/minute' -> (300, 60). A bad value falls back rather than failing."""
    try:
        count, period = str(text).strip().lower().split("/")
        return int(count), _PERIODS[period.strip().rstrip("s")]
    except (ValueError, KeyError):
        return fallback


def over_default_limit(user_id: str) -> bool:
    """Every signed-in request also counts against RATELIMIT_DEFAULT per user."""
    if current_app.config.get("TESTING") and not current_app.config.get("RATELIMIT_IN_TESTS"):
        return False
    count, window = parse_limit(current_app.config.get("RATELIMIT_DEFAULT", "300/minute"))
    return not rate_limiter.is_allowed(f"default:{user_id}", max_requests=count, window_seconds=window)


TOO_MANY = {"error": {"code": "TOO_MANY_REQUESTS", "message": "Too many requests; slow down and try again in a minute."}}


def client_ip() -> str:
    """The visitor's address. Behind trusted proxies, ProxyFix (create_app,
    TRUSTED_PROXY_HOPS) has already put the right X-Forwarded-For entry here;
    the raw header is never read, since a visitor can write anything in it."""
    return request.remote_addr or "unknown"

def rate_limit(max_requests: int, window_seconds: int = 60, key_func: Optional[Callable] = None):
    """
    Rate limiting decorator applying per-IP and per-User throttling.
    """
    def decorator(f: Callable) -> Callable:
        @wraps(f)
        def decorated(*args, **kwargs):
            if current_app.config.get("TESTING") and not current_app.config.get("RATELIMIT_IN_TESTS"):
                return f(*args, **kwargs)
            user_id = getattr(g, "user_id", None)
            base_key = f"{f.__name__}:{user_id if user_id else client_ip()}"
            if key_func:
                base_key = f"{base_key}:{key_func()}"

            if not rate_limiter.is_allowed(base_key, max_requests=max_requests, window_seconds=window_seconds):
                return jsonify({
                    "error": {
                        "code": "TOO_MANY_REQUESTS",
                        "message": f"Rate limit exceeded. Maximum {max_requests} requests per {window_seconds} seconds."
                    }
                }), 429

            return f(*args, **kwargs)
        return decorated
    return decorator

def validate_image_upload(file_storage) -> tuple:
    """
    Deep MIME type sniffing, file size bounds, and Pillow image dimension checks.
    Returns (is_valid: bool, error_message: str, image_bytes: bytes, image_format: str, dimensions: tuple)
    """
    if not file_storage or not file_storage.filename:
        return False, "No file provided for upload.", None, None, None

    # Read bytes into memory
    file_bytes = file_storage.read()
    file_storage.seek(0)

    # Size check
    max_size = current_app.config.get("MAX_CONTENT_LENGTH", 10 * 1024 * 1024)
    if len(file_bytes) > max_size:
        return False, f"File exceeds maximum allowed size of {max_size // (1024*1024)}MB.", None, None, None

    # Deep Magic Byte sniffing
    # JPEG: starts with FF D8 FF
    # PNG: starts with 89 50 4E 47 0D 0A 1A 0A
    # WEBP: starts with RIFF .... WEBP
    is_jpeg = file_bytes.startswith(b"\xff\xd8\xff")
    is_png = file_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_webp = len(file_bytes) > 12 and file_bytes[:4] == b"RIFF" and file_bytes[8:12] == b"WEBP"

    if not (is_jpeg or is_png or is_webp):
        return False, "Invalid image format. Only genuine JPEG, PNG, and WebP images are allowed.", None, None, None

    # Image dimension check using Pillow
    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()

        # Reopen for properties after verify()
        with Image.open(io.BytesIO(file_bytes)) as img:
            width, height = img.size
            min_dim = current_app.config.get("MIN_IMAGE_DIMENSION", 150)
            max_dim = current_app.config.get("MAX_IMAGE_DIMENSION", 6000)

            if width < min_dim or height < min_dim:
                return False, f"Image dimensions too small ({width}x{height}). Minimum is {min_dim}x{min_dim}px.", None, None, None
            if width > max_dim or height > max_dim:
                return False, f"Image dimensions too large ({width}x{height}). Maximum is {max_dim}x{max_dim}px.", None, None, None

            fmt = (img.format or "PNG").lower()
            return True, "", file_bytes, fmt, (width, height)
    except Exception as e:
        return False, f"Corrupted or invalid image: {str(e)}", None, None, None

# Type alias helper for return signature
Tuple_Validation = tuple

def register_error_handlers(app):
    """Uniform JSON error shapes across all HTTP and exception codes."""
    @app.errorhandler(400)
    def bad_request(e):
        return jsonify({"error": {"code": "BAD_REQUEST", "message": str(e.description if hasattr(e, 'description') else "Bad request")}}), 400

    @app.errorhandler(401)
    def unauthorized(e):
        return jsonify({"error": {"code": "UNAUTHORIZED", "message": "Authentication required."}}), 401

    @app.errorhandler(403)
    def forbidden(e):
        return jsonify({"error": {"code": "FORBIDDEN", "message": "You do not have permission to access this resource."}}), 403

    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"error": {"code": "NOT_FOUND", "message": "The requested resource was not found."}}), 404

    @app.errorhandler(405)
    def method_not_allowed(e):
        return jsonify({"error": {"code": "METHOD_NOT_ALLOWED", "message": "HTTP method not allowed for this route."}}), 405

    @app.errorhandler(413)
    def payload_too_large(e):
        return jsonify({
            "error": {
                "code": "PAYLOAD_TOO_LARGE",
                "message": "File exceeds maximum allowed upload size (10 MB)."
            }
        }), 413

    @app.errorhandler(415)
    def unsupported_media_type(e):
        return jsonify({
            "error": {
                "code": "UNSUPPORTED_MEDIA_TYPE",
                "message": str(e.description if hasattr(e, 'description') and e.description else "Unsupported media type. Please upload JPEG, PNG, or WebP.")
            }
        }), 415

    @app.errorhandler(422)
    def unprocessable(e):
        return jsonify({"error": {"code": "UNPROCESSABLE_ENTITY", "message": "Validation failed on payload."}}), 422

    @app.errorhandler(429)
    def ratelimit_exceeded(e):
        return jsonify({"error": {"code": "TOO_MANY_REQUESTS", "message": "Rate limit exceeded. Try again later."}}), 429

    @app.errorhandler(500)
    def server_error(e):
        logger.error(f"Internal server error: {e}", exc_info=True)
        return jsonify({
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected server error occurred."
            }
        }), 500

    @app.errorhandler(Exception)
    def unhandled_error(e):
        # Any exception no handler caught. Without this, debug mode (or
        # PROPAGATE_EXCEPTIONS) skips the 500 handler and shows Werkzeug's
        # debugger page: a stack trace in the response. HTTP errors (404,
        # 405, ...) keep going to their own handlers above.
        if isinstance(e, HTTPException):
            return e
        logger.error(f"Unhandled error: {type(e).__name__}", exc_info=True)
        return jsonify({
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected server error occurred."
            }
        }), 500

def audit_log(event: str, user_id: Optional[str] = None, details: Optional[dict] = None):
    """Structured audit logging for security and mutations."""
    logger.info(f"AUDIT_EVENT: event={event} user_id={user_id} details={details or {}}")
