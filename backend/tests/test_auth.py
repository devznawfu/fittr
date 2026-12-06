import json

import pytest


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


def test_google_auth_url(client):
    res = client.get("/api/auth/google")
    assert res.status_code == 200
    assert "authorization_url" in res.get_json()
    assert "state" in res.get_json()

def test_google_auth_real_oauth_url_and_missing_code(client, monkeypatch):
    monkeypatch.setitem(client.application.config, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setitem(client.application.config, "GOOGLE_CLIENT_SECRET", "test-google-client-secret")
    monkeypatch.setitem(client.application.config, "GOOGLE_REDIRECT_URI", "http://localhost:3000/auth/callback")

    res = client.get("/api/auth/google")
    assert res.status_code == 200
    data = res.get_json()
    assert data["authorization_url"].startswith("https://accounts.google.com/o/oauth2/v2/auth?")
    assert "client_id=test-google-client-id" in data["authorization_url"]
    assert "mock_google" not in data["authorization_url"]

    # Missing code with valid state must return 400 MISSING_OAUTH_CODE
    cb_res = client.get(f"/api/auth/google/callback?state={data['state']}&mock_google=false")
    assert cb_res.status_code == 400
    assert cb_res.get_json()["error"]["code"] == "MISSING_OAUTH_CODE"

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

