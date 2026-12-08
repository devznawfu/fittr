import time

import jwt
import pytest
import requests
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core.security import generate_oauth_state, verify_oauth_state
from app.models.base import db
from app.models.user import User


@pytest.mark.parametrize("path", [
    "/api/auth/register",
    "/api/auth/login",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
])
def test_password_endpoints_are_gone(client, path):
    """Sign-in is Google-only (CLAUDE.md section 3.1)."""
    res = client.post(path, json={"email": "a@fittr.dev", "password": "Password123!"})
    assert res.status_code == 404


# ---------------------------------------------------------------------------
# Google sign-in (External API #1). Tests sign their own ID tokens with a
# throwaway RSA key and stub Google's token endpoint: no network access.
# ---------------------------------------------------------------------------

CLIENT_ID = "test-client-id.apps.googleusercontent.com"
_GOOGLE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def make_id_token(key=_GOOGLE_KEY, **overrides):
    now = int(time.time())
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": "google-sub-123",
        "email": "alex@example.com",
        "email_verified": True,
        "name": "Alex Rivera",
        "picture": "https://lh3.googleusercontent.com/a/alex.png",
        "iat": now,
        "exp": now + 3600,
    }
    claims.update(overrides)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "test-kid"})


class FakeTokenResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self.ok = status_code < 400
        self._payload = payload if payload is not None else {}

    def json(self):
        return self._payload


@pytest.fixture
def google_env(client, monkeypatch):
    """Configures Google credentials and stubs Google's token endpoint + JWKS.

    Set google_env["response"] to control what the token endpoint returns.
    """
    from app.core import google_oidc

    monkeypatch.setitem(client.application.config, "GOOGLE_CLIENT_ID", CLIENT_ID)
    monkeypatch.setitem(client.application.config, "GOOGLE_CLIENT_SECRET", "test-secret")
    state = {"response": FakeTokenResponse(200, {"id_token": make_id_token()}), "calls": []}

    def fake_post(url, data=None, timeout=None, **kwargs):
        state["calls"].append({"url": url, "data": data, "timeout": timeout})
        resp = state["response"]
        if isinstance(resp, Exception):
            raise resp
        return resp

    monkeypatch.setattr(google_oidc.requests, "post", fake_post)
    monkeypatch.setattr(google_oidc, "get_signing_key", lambda token: _GOOGLE_KEY.public_key())
    return state


def _sign_in(client, code="auth-code"):
    state = client.get("/api/auth/google").get_json()["state"]
    return client.get(f"/api/auth/google/callback?code={code}&state={state}")


def test_google_not_configured_returns_503(client):
    res = client.get("/api/auth/google")
    assert res.status_code == 503
    assert res.get_json()["error"]["code"] == "GOOGLE_NOT_CONFIGURED"

    # The old mock shortcut must not sign anyone in.
    cb = client.get("/api/auth/google/callback?mock_google=true&email=victim@fittr.dev&state=x")
    assert cb.status_code == 503
    assert User.query.count() == 0


def test_google_auth_url(client, google_env):
    res = client.get("/api/auth/google")
    assert res.status_code == 200
    data = res.get_json()
    assert data["authorization_url"].startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    assert f"client_id={CLIENT_ID}" in data["authorization_url"]
    assert "scope=openid+email+profile" in data["authorization_url"]
    assert "mock_google" not in data["authorization_url"]
    assert "mode" not in data
    assert verify_oauth_state(data["state"])


def test_callback_rejects_bad_state(client, google_env):
    res = client.get("/api/auth/google/callback?code=abc&state=1:2:forged")
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "CSRF_DETECTED"
    assert google_env["calls"] == []


def test_callback_missing_code(client, google_env):
    state = client.get("/api/auth/google").get_json()["state"]
    res = client.get(f"/api/auth/google/callback?state={state}")
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "MISSING_OAUTH_CODE"


def test_sign_in_creates_user_with_mapping(client, google_env):
    google_env["response"] = FakeTokenResponse(200, {"id_token": make_id_token(
        email="  Alex.Rivera@Example.COM ", name=None,
    )})
    res = _sign_in(client, code="the-code")
    assert res.status_code == 200, res.get_json()
    data = res.get_json()

    # Server-side exchange sent the code and our secret, with the 10 s timeout.
    call = google_env["calls"][0]
    assert call["url"] == "https://oauth2.googleapis.com/token"
    assert call["data"]["code"] == "the-code"
    assert call["data"]["client_secret"] == "test-secret"
    assert call["timeout"] == 10

    user = User.query.one()
    assert user.google_id == "google-sub-123"
    assert user.email == "alex.rivera@example.com"           # trim + lowercase
    assert user.name == "alex.rivera"                         # default: email local part
    assert user.avatar_url == "https://lh3.googleusercontent.com/a/alex.png"
    assert user.onboarding_completed is False
    assert data["user"]["onboarding_completed"] is False
    assert "refresh_token" in res.headers.get("Set-Cookie", "")

    me = client.get("/api/users/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.status_code == 200
    assert me.get_json()["user"]["google_connected"] is True
    assert "has_password" not in me.get_json()["user"]


def test_returning_user_matched_by_sub_keeps_edited_avatar(client, google_env):
    db.session.add(User(google_id="google-sub-123", email="alex@example.com",
                        name="Alex", avatar_url="https://my.own/avatar.png"))
    db.session.commit()

    google_env["response"] = FakeTokenResponse(200, {"id_token": make_id_token(
        picture="https://lh3.googleusercontent.com/a/new.png",
    )})
    res = _sign_in(client)
    assert res.status_code == 200
    assert User.query.count() == 1
    assert User.query.one().avatar_url == "https://my.own/avatar.png"  # user's choice wins


def test_existing_email_row_gets_linked(client, google_env):
    db.session.add(User(email="alex@example.com", name="Alex"))
    db.session.commit()

    res = _sign_in(client)
    assert res.status_code == 200
    user = User.query.one()
    assert user.google_id == "google-sub-123"


def test_email_linked_to_other_google_account_conflicts(client, google_env):
    db.session.add(User(email="alex@example.com", google_id="someone-else"))
    db.session.commit()

    res = _sign_in(client)
    assert res.status_code == 409
    assert res.get_json()["error"]["code"] == "ACCOUNT_CONFLICT"


@pytest.mark.parametrize("token_kwargs", [
    {"aud": "another-app.apps.googleusercontent.com"},
    {"iss": "https://evil.example.com"},
    {"exp": int(time.time()) - 3600},   # well past the clock-skew leeway
    {"key": _OTHER_KEY},                 # not signed by Google
    {"sub": None},
], ids=["wrong-aud", "wrong-iss", "expired", "bad-signature", "no-sub"])
def test_invalid_id_token_is_rejected(client, google_env, token_kwargs):
    google_env["response"] = FakeTokenResponse(200, {"id_token": make_id_token(**token_kwargs)})
    res = _sign_in(client)
    assert res.status_code == 401
    assert res.get_json()["error"]["code"] == "INVALID_ID_TOKEN"
    assert User.query.count() == 0


def test_small_clock_skew_is_tolerated(client, google_env):
    """Google's clock a little ahead of ours: iat is a few seconds 'in the future'."""
    google_env["response"] = FakeTokenResponse(200, {"id_token": make_id_token(
        iat=int(time.time()) + 5,
    )})
    res = _sign_in(client)
    assert res.status_code == 200, res.get_json()


def test_rejection_reason_is_logged_without_the_token(client, google_env, caplog):
    token = make_id_token(aud="another-app.apps.googleusercontent.com")
    google_env["response"] = FakeTokenResponse(200, {"id_token": token})
    with caplog.at_level("INFO", logger="fittr.audit"):
        _sign_in(client)
    assert "InvalidAudienceError" in caplog.text
    assert token not in caplog.text


def test_unverified_email_is_rejected(client, google_env):
    google_env["response"] = FakeTokenResponse(200, {"id_token": make_id_token(email_verified=False)})
    res = _sign_in(client)
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "EMAIL_NOT_VERIFIED"
    assert User.query.count() == 0


@pytest.mark.parametrize("response,status,code", [
    (FakeTokenResponse(400, {"error": "invalid_grant"}), 400, "OAUTH_EXCHANGE_FAILED"),
    (FakeTokenResponse(503), 502, "OAUTH_UPSTREAM_ERROR"),
    (requests.Timeout("timed out"), 502, "OAUTH_UPSTREAM_ERROR"),
    (FakeTokenResponse(200, {"access_token": "no-id-token"}), 401, "INVALID_ID_TOKEN"),
], ids=["code-rejected", "google-5xx", "timeout", "no-id-token"])
def test_token_exchange_failures(client, google_env, response, status, code):
    google_env["response"] = response
    res = _sign_in(client)
    assert res.status_code == status
    assert res.get_json()["error"]["code"] == code
    assert User.query.count() == 0


def test_oauth_state_tamper_and_expiry(app):
    state = generate_oauth_state()
    assert verify_oauth_state(state)
    ts, nonce, sig = state.split(":")
    assert not verify_oauth_state(f"{ts}:{nonce}x:{sig}")
    assert not verify_oauth_state(f"{int(ts) - 601}:{nonce}:{sig}")
    assert not verify_oauth_state("garbage")


def test_user_onboarding(client, auth_headers):
    res = client.post("/api/users/me/onboarding", headers=auth_headers, json={
        "body_type": "athletic",
        "style_preference": "minimalist",
        "sizes": {"tops": "L", "bottoms": "32"}
    })
    assert res.status_code == 200
    user_data = res.get_json()["user"]
    assert user_data["body_type"] == "athletic"
    assert user_data["style_preference"] == "minimalist"
    assert user_data["onboarding_completed"] is True



def test_missing_cryptography_is_a_clear_503(client, google_env, monkeypatch):
    """Without the cryptography package, Google's RS256 signature can't be
    checked. Say so up front instead of crashing at the callback."""
    from app.core import google_oidc

    monkeypatch.setattr(google_oidc, "crypto_available", lambda: False)
    res = client.get("/api/auth/google")
    assert res.status_code == 503
    body = res.get_json()["error"]
    assert body["code"] == "SIGN_IN_UNAVAILABLE"
    assert "cryptography" in body["message"]

    cb = client.get("/api/auth/google/callback?code=abc&state=x")
    assert cb.status_code == 503
    assert google_env["calls"] == []
    assert User.query.count() == 0


def test_a_state_from_another_browser_is_refused(client, app, google_env):
    """Login CSRF: an attacker's own valid state + code, replayed in a victim's
    browser (which never started a sign-in), must not sign the victim in."""
    attacker = app.test_client()
    state = attacker.get("/api/auth/google").get_json()["state"]
    res = client.get(f"/api/auth/google/callback?code=attacker-code&state={state}")
    assert res.status_code == 403
    assert res.get_json()["error"]["code"] == "CSRF_DETECTED"


def test_the_nonce_cookie_is_httponly_and_cleared_after_sign_in(client, google_env):
    res = client.get("/api/auth/google")
    cookie = res.headers.get("Set-Cookie", "")
    assert "oauth_nonce=" in cookie and "HttpOnly" in cookie and "Path=/api/auth" in cookie
    state = res.get_json()["state"]
    done = client.get(f"/api/auth/google/callback?code=abc&state={state}")
    assert done.status_code == 200
    assert any(c.startswith("oauth_nonce=;") for c in done.headers.getlist("Set-Cookie"))


def test_sign_out_revokes_the_refresh_token(client, google_env):
    state = client.get("/api/auth/google").get_json()["state"]
    assert client.get(f"/api/auth/google/callback?code=abc&state={state}").status_code == 200
    stolen = client.get_cookie("refresh_token", path="/api/auth").value
    assert client.post("/api/auth/refresh").status_code == 200  # rotates, still valid
    assert client.post("/api/auth/logout").status_code == 200
    res = client.post("/api/auth/refresh", json={"refresh_token": stolen})
    assert res.status_code == 401
    assert client.post("/api/auth/logout").status_code == 200  # repeat is harmless


def test_google_signing_keys_unreachable_is_a_502(monkeypatch):
    """Google's JWKS endpoint is a second upstream call; its outage is a 502
    (try again), not a 401 that blames the user's token."""
    import jwt as pyjwt
    from app.core import google_oidc

    class DownJWKS:
        def get_signing_key_from_jwt(self, token):
            raise pyjwt.PyJWKClientConnectionError("timed out")

    monkeypatch.setattr(google_oidc, "_get_jwks_client", lambda: DownJWKS())
    with pytest.raises(google_oidc.GoogleAuthError) as err:
        google_oidc.get_signing_key("header.payload.sig")
    assert err.value.status == 502 and err.value.code == "OAUTH_UPSTREAM_ERROR"
