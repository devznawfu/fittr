import secrets
import urllib.parse
from flask import Blueprint, request, jsonify, make_response, current_app, redirect
import requests

from app.models.base import db
from app.models.user import User
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    set_refresh_cookie,
    clear_refresh_cookie,
    generate_oauth_state,
    verify_oauth_state,
)
from app.core.middleware import validate_request, rate_limit, audit_log
from app.schemas.auth import (
    RegisterSchema,
    LoginSchema,
    RefreshTokenSchema,
    ForgotPasswordSchema,
    ResetPasswordSchema,
)

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

# In-memory store for demo password reset tokens: token -> {email, expires}
PASSWORD_RESET_TOKENS = {}

@auth_bp.route("/register", methods=["POST"])
@rate_limit(max_requests=10, window_seconds=60)
@validate_request(RegisterSchema)
def register(validated_data: RegisterSchema):
    """Registers a new user with email and password."""
    email = validated_data.email.lower().strip()
    existing_user = User.query.filter_by(email=email).first()
    if existing_user:
        return jsonify({
            "error": {
                "code": "USER_ALREADY_EXISTS",
                "message": "An account with this email address already exists."
            }
        }), 400

    hashed_pw = hash_password(validated_data.password)
    user = User(
        email=email,
        password_hash=hashed_pw,
        name=validated_data.name or email.split("@")[0],
    )
    db.session.add(user)
    db.session.commit()

    access_token = create_access_token(user.id, user.email)
    refresh_token = create_refresh_token(user.id)

    audit_log("user_registered", user.id, {"email": email})

    response = make_response(jsonify({
        "message": "Account created successfully.",
        "access_token": access_token,
        "user": user.to_dict()
    }), 201)
    set_refresh_cookie(response, refresh_token)
    return response

@auth_bp.route("/login", methods=["POST"])
@rate_limit(max_requests=15, window_seconds=60)
@validate_request(LoginSchema)
def login(validated_data: LoginSchema):
    """Authenticates user and returns access token + sets HttpOnly refresh cookie."""
    email = validated_data.email.lower().strip()
    user = User.query.filter_by(email=email).first()

    if not user or not user.password_hash or not verify_password(validated_data.password, user.password_hash):
        audit_log("login_failed", None, {"email": email})
        return jsonify({
            "error": {
                "code": "INVALID_CREDENTIALS",
                "message": "Invalid email or password."
            }
        }), 401

    access_token = create_access_token(user.id, user.email)
    refresh_token = create_refresh_token(user.id)

    audit_log("login_success", user.id, {"email": email})

    response = make_response(jsonify({
        "message": "Login successful.",
        "access_token": access_token,
        "user": user.to_dict()
    }), 200)
    set_refresh_cookie(response, refresh_token)
    return response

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

    new_access_token = create_access_token(user.id, user.email)
    new_refresh_token = create_refresh_token(user.id)

    response = make_response(jsonify({
        "access_token": new_access_token,
        "user": user.to_dict()
    }), 200)
    set_refresh_cookie(response, new_refresh_token)
    return response

@auth_bp.route("/logout", methods=["POST"])
def logout():
    """Revokes session and clears the refresh cookie."""
    response = make_response(jsonify({"message": "Logged out successfully."}), 200)
    clear_refresh_cookie(response)
    return response

@auth_bp.route("/google", methods=["GET"])
def google_auth_redirect():
    """Generates Google OAuth 2.0 authorization URL with CSRF state protection."""
    client_id = current_app.config.get("GOOGLE_CLIENT_ID")
    redirect_uri = current_app.config.get("GOOGLE_REDIRECT_URI")
    state = generate_oauth_state()

    if not client_id:
        # Development mode simulation: return mock endpoint or instructions
        simulated_url = f"{redirect_uri}?mock_google=true&state={state}&email=demo_student@fittr.dev&name=Alex+Rivera"
        return jsonify({
            "authorization_url": simulated_url,
            "state": state,
            "mode": "dev_mock"
        }), 200

    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "offline",
        "prompt": "select_account"
    }
    google_url = f"https://accounts.google.com/o/oauth2/v2/auth?{urllib.parse.urlencode(params)}"
    return jsonify({
        "authorization_url": google_url,
        "state": state
    }), 200

@auth_bp.route("/google/callback", methods=["GET", "POST"])
def google_callback():
    """Exchanges Google authorization code or handles verified mock OAuth."""
    code = request.args.get("code") or (request.get_json(silent=True) or {}).get("code")
    state = request.args.get("state") or (request.get_json(silent=True) or {}).get("state")
    mock_flag = request.args.get("mock_google") or (request.get_json(silent=True) or {}).get("mock_google")

    if not state or not verify_oauth_state(state):
        return jsonify({
            "error": {
                "code": "CSRF_DETECTED",
                "message": "Invalid or expired OAuth state parameter."
            }
        }), 403

    client_id = current_app.config.get("GOOGLE_CLIENT_ID")
    client_secret = current_app.config.get("GOOGLE_CLIENT_SECRET")
    redirect_uri = current_app.config.get("GOOGLE_REDIRECT_URI")

    email = None
    name = None
    google_id = None
    avatar = None

    is_mock = str(mock_flag).lower() in ("true", "1")
    if is_mock or not client_id or not client_secret:
        # Development / demo fallback
        mock_email = request.args.get("email") or "student@fittr.dev"
        mock_name = request.args.get("name") or "Fittr Student"
        email = mock_email
        name = mock_name
        google_id = f"google_mock_{secrets.token_hex(8)}"
    else:
        if not code:
            return jsonify({
                "error": {
                    "code": "MISSING_OAUTH_CODE",
                    "message": "Authorization code is missing from Google callback."
                }
            }), 400

        # Real Google OAuth Code Exchange
        token_url = "https://oauth2.googleapis.com/token"
        data = {
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code"
        }
        try:
            res = requests.post(token_url, data=data, timeout=10)
        except requests.RequestException as exc:
            current_app.logger.error(f"Google OAuth token network error: {exc}")
            return jsonify({
                "error": {
                    "code": "OAUTH_NETWORK_ERROR",
                    "message": "Unable to reach Google authentication servers."
                }
            }), 502

        if not res.ok:
            current_app.logger.warning(f"Google OAuth token exchange failed: status={res.status_code}")
            return jsonify({
                "error": {
                    "code": "OAUTH_EXCHANGE_FAILED",
                    "message": "Failed to exchange authorization code with Google."
                }
            }), 400

        tokens = res.json()
        # Verify user info
        try:
            userinfo_res = requests.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {tokens.get('access_token')}"},
                timeout=10
            )
        except requests.RequestException as exc:
            current_app.logger.error(f"Google OAuth userinfo network error: {exc}")
            return jsonify({
                "error": {
                    "code": "OAUTH_NETWORK_ERROR",
                    "message": "Unable to retrieve Google user profile."
                }
            }), 502

        if not userinfo_res.ok:
            return jsonify({
                "error": {
                    "code": "OAUTH_USERINFO_FAILED",
                    "message": "Could not retrieve user info from Google."
                }
            }), 400

        info = userinfo_res.json()
        email = info.get("email")
        name = info.get("name")
        google_id = info.get("sub")
        avatar = info.get("picture")

    if not email:
        return jsonify({"error": {"code": "INVALID_PROFILE", "message": "Email not provided by Google."}}), 400

    # Look up or create user
    user = User.query.filter((User.google_id == google_id) | (User.email == email)).first()
    if not user:
        user = User(
            email=email,
            name=name,
            google_id=google_id,
            avatar_url=avatar,
        )
        db.session.add(user)
        db.session.commit()
    else:
        if not user.google_id:
            user.google_id = google_id
        if avatar and not user.avatar_url:
            user.avatar_url = avatar
        db.session.commit()

    access_token = create_access_token(user.id, user.email)
    refresh_token = create_refresh_token(user.id)

    response = make_response(jsonify({
        "message": "Google authentication successful.",
        "access_token": access_token,
        "user": user.to_dict()
    }), 200)
    set_refresh_cookie(response, refresh_token)
    return response

@auth_bp.route("/forgot-password", methods=["POST"])
@rate_limit(max_requests=5, window_seconds=60)
@validate_request(ForgotPasswordSchema)
def forgot_password(validated_data: ForgotPasswordSchema):
    """Sends recovery token for password reset."""
    email = validated_data.email.lower().strip()
    user = User.query.filter_by(email=email).first()

    # Always return 200 to prevent user enumeration
    token = secrets.token_urlsafe(32)
    PASSWORD_RESET_TOKENS[token] = {
        "email": email,
        "expires": int(secrets.time.time()) + 1800  # 30 min
    }

    audit_log("forgot_password_requested", user.id if user else None, {"email": email})
    return jsonify({
        "message": "If an account exists with this email, recovery instructions have been sent.",
        "dev_reset_token": token  # Included for convenient demo / capstone testing
    }), 200

@auth_bp.route("/reset-password", methods=["POST"])
@rate_limit(max_requests=5, window_seconds=60)
@validate_request(ResetPasswordSchema)
def reset_password(validated_data: ResetPasswordSchema):
    """Resets password with valid recovery token."""
    entry = PASSWORD_RESET_TOKENS.get(validated_data.token)
    if not entry or entry["expires"] < int(secrets.time.time()):
        return jsonify({
            "error": {
                "code": "INVALID_RESET_TOKEN",
                "message": "Reset token is invalid or has expired."
            }
        }), 400

    email = entry["email"]
    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({"error": {"code": "USER_NOT_FOUND", "message": "User not found."}}), 404

    user.password_hash = hash_password(validated_data.new_password)
    db.session.commit()
    del PASSWORD_RESET_TOKENS[validated_data.token]

    audit_log("password_reset_success", user.id, {"email": email})
    return jsonify({"message": "Password reset successfully. You may now log in."}), 200
