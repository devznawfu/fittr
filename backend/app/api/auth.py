import urllib.parse
from flask import Blueprint, request, jsonify, make_response, current_app
from sqlalchemy.exc import IntegrityError

from app.models.base import db
from app.models.user import User
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    set_refresh_cookie,
    clear_refresh_cookie,
    generate_oauth_state,
    verify_oauth_state,
    OAUTH_NONCE_COOKIE,
    set_oauth_nonce_cookie,
    clear_oauth_nonce_cookie,
    state_belongs_to_browser,
)
from app.core.middleware import rate_limit, audit_log
from app.core import google_oidc
from app.core.google_oidc import (
    GOOGLE_AUTH_URL,
    GoogleAuthError,
    exchange_code,
    verify_id_token,
)

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _error(status: int, code: str, message: str):
    return jsonify({"error": {"code": code, "message": message}}), status


def _google_config():
    """Returns (client_id, client_secret, redirect_uri), or None if not configured."""
    client_id = current_app.config.get("GOOGLE_CLIENT_ID")
    client_secret = current_app.config.get("GOOGLE_CLIENT_SECRET")
    redirect_uri = current_app.config.get("GOOGLE_REDIRECT_URI")
    if not client_id or not client_secret or not redirect_uri:
        return None
    return client_id, client_secret, redirect_uri


GOOGLE_NOT_CONFIGURED = (
    503,
    "GOOGLE_NOT_CONFIGURED",
    "Google sign-in is not configured on this server. "
    "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see backend/.env.example).",
)

SIGN_IN_PACKAGES_MISSING = (
    503,
    "SIGN_IN_UNAVAILABLE",
    "Google sign-in can't run on this server: the 'cryptography' package is not "
    "installed, so Google's signature can't be checked. In backend/, run "
    "pip install -r requirements.txt with the same Python that runs the API.",
)


@auth_bp.route("/refresh", methods=["POST"])
@rate_limit(max_requests=30, window_seconds=60)
def refresh_token():
    """
    Rotates access token. Reads refresh token from HttpOnly cookie or body.
    """
    token = request.cookies.get("refresh_token")
    if not token:
        body = request.get_json(silent=True) or {}
        token = body.get("refresh_token")

    if not token:
        return jsonify({
            "error": {
                "code": "MISSING_REFRESH_TOKEN",
                "message": "Refresh token cookie or payload missing."
            }
        }), 401

    payload = decode_token(token, expected_type="refresh")
    if not payload:
        return jsonify({
            "error": {
                "code": "INVALID_REFRESH_TOKEN",
                "message": "Refresh token is expired or invalid."
            }
        }), 401

    user_id = payload.get("sub")
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({
            "error": {
                "code": "USER_NOT_FOUND",
                "message": "User no longer exists."
            }
        }), 401
    if payload.get("ver", 0) != (user.token_version or 0):
        # Issued before a sign-out: revoked.
        return _error(401, "INVALID_REFRESH_TOKEN", "You signed out; please sign in again.")

    new_access_token = create_access_token(user.id, user.email)
    new_refresh_token = create_refresh_token(user.id, version=user.token_version)

    response = make_response(jsonify({
        "access_token": new_access_token,
        "user": user.to_dict()
    }), 200)
    set_refresh_cookie(response, new_refresh_token)
    return response

@auth_bp.route("/logout", methods=["POST"])
def logout():
    """Signs out: revokes this user's refresh tokens (all devices) and clears
    the cookie. Safe to repeat."""
    token = request.cookies.get("refresh_token")
    payload = decode_token(token, expected_type="refresh") if token else None
    user = db.session.get(User, payload.get("sub")) if payload else None
    if user is not None and payload.get("ver", 0) == (user.token_version or 0):
        user.token_version = (user.token_version or 0) + 1
        db.session.commit()
    audit_log("sign_out", payload.get("sub") if payload else None)

    response = make_response(jsonify({"message": "Logged out successfully."}), 200)
    clear_refresh_cookie(response)
    return response


@auth_bp.route("/google", methods=["GET"])
@rate_limit(max_requests=20, window_seconds=60)
def google_auth_redirect():
    """Step 1 of sign-in: build Google's consent URL with a signed anti-CSRF state."""
    config = _google_config()
    if config is None:
        return _error(*GOOGLE_NOT_CONFIGURED)
    if not google_oidc.crypto_available():
        return _error(*SIGN_IN_PACKAGES_MISSING)
    client_id, _, redirect_uri = config

    state = generate_oauth_state()
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "prompt": "select_account",
    }
    response = make_response(jsonify({
        "authorization_url": f"{GOOGLE_AUTH_URL}?{urllib.parse.urlencode(params)}",
        "state": state,
    }), 200)
    set_oauth_nonce_cookie(response, state)
    return response


@auth_bp.route("/google/callback", methods=["GET", "POST"])
@rate_limit(max_requests=20, window_seconds=60)
def google_callback():
    """
    Step 2 of sign-in: verify state, exchange the code, verify the ID token,
    then map its claims onto a users row (CLAUDE.md section 7.1).
    """
    body = request.get_json(silent=True) or {}
    code = request.args.get("code") or body.get("code")
    state = request.args.get("state") or body.get("state")

    config = _google_config()
    if config is None:
        return _error(*GOOGLE_NOT_CONFIGURED)
    if not google_oidc.crypto_available():
        return _error(*SIGN_IN_PACKAGES_MISSING)
    client_id, client_secret, redirect_uri = config

    if not state or not verify_oauth_state(state):
        audit_log("sign_in_failed", None, {"code": "CSRF_DETECTED"})
        return _error(403, "CSRF_DETECTED", "Invalid or expired OAuth state parameter.")
    if not state_belongs_to_browser(state, request.cookies.get(OAUTH_NONCE_COOKIE)):
        audit_log("sign_in_failed", None, {"code": "CSRF_DETECTED", "reason": "state not started in this browser"})
        return _error(403, "CSRF_DETECTED",
                      "This sign-in wasn't started in this browser. Please sign in again.")

    if not code:
        return _error(400, "MISSING_OAUTH_CODE", "Authorization code is missing from Google callback.")

    try:
        id_token = exchange_code(code, client_id, client_secret, redirect_uri)
        claims = verify_id_token(id_token, client_id)
        user, created = _upsert_google_user(claims)
    except GoogleAuthError as exc:
        details = {"code": exc.code}
        if exc.reason:
            details["reason"] = exc.reason
        audit_log("sign_in_failed", None, details)
        return _error(exc.status, exc.code, exc.message)

    audit_log("sign_in", user.id, {"provider": "google", "new_user": created})

    response = make_response(jsonify({
        "message": "Google authentication successful.",
        "access_token": create_access_token(user.id, user.email),
        "user": user.to_dict(),
    }), 200)
    set_refresh_cookie(response, create_refresh_token(user.id, version=user.token_version))
    clear_oauth_nonce_cookie(response)  # one sign-in per state
    return response


def _upsert_google_user(claims: dict):
    """
    Data mapping, Google ID token claims -> users (CLAUDE.md section 7.1).
    Returns (user, created). Only called with an already-verified token.
    """
    google_id = claims["sub"]                                  # key strategy
    email = (claims.get("email") or "").strip().lower()        # trim + lowercase
    if not email:
        raise GoogleAuthError(400, "INVALID_PROFILE", "Email not provided by Google.")
    name = (claims.get("name") or "").strip() or email.split("@")[0]  # default
    picture = claims.get("picture")

    created = False
    user = User.query.filter_by(google_id=google_id).first()
    if user is None:
        # Link a pre-existing row by (verified) email, else insert a new user.
        user = User.query.filter_by(email=email).first()
        if user is not None:
            if user.google_id and user.google_id != google_id:
                raise GoogleAuthError(
                    409,
                    "ACCOUNT_CONFLICT",
                    "This email is already linked to a different Google account.",
                )
            user.google_id = google_id
        else:
            user = User(
                google_id=google_id,
                email=email,
                name=name,
                avatar_url=picture,
                onboarding_completed=False,
            )
            db.session.add(user)
            created = True

    if not user.name:
        user.name = name
    if picture and not user.avatar_url:
        # Conflict rule: a user-edited avatar wins over Google's.
        user.avatar_url = picture

    try:
        db.session.commit()
    except IntegrityError:
        # Two first sign-ins raced; the other request inserted the row.
        db.session.rollback()
        user = User.query.filter_by(google_id=google_id).first()
        if user is None:
            raise GoogleAuthError(409, "ACCOUNT_CONFLICT", "Could not link this Google account.")
        created = False
    return user, created
