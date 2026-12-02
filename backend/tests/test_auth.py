import json

def test_register_success(client):
    res = client.post("/api/auth/register", json={
        "email": "newuser@fittr.dev",
        "password": "SecurePassword123!",
        "name": "Alex Student"
    })
    assert res.status_code == 201
    data = res.get_json()
    assert "access_token" in data
    assert data["user"]["email"] == "newuser@fittr.dev"
    assert "refresh_token" in res.headers.get("Set-Cookie", "")

def test_register_duplicate(client):
    payload = {"email": "dup@fittr.dev", "password": "Password123!"}
    res1 = client.post("/api/auth/register", json=payload)
    assert res1.status_code == 201
    res2 = client.post("/api/auth/register", json=payload)
    assert res2.status_code == 400
    assert res2.get_json()["error"]["code"] == "USER_ALREADY_EXISTS"

def test_login_success(client):
    client.post("/api/auth/register", json={
        "email": "loginuser@fittr.dev",
        "password": "Password123!"
    })
    res = client.post("/api/auth/login", json={
        "email": "loginuser@fittr.dev",
        "password": "Password123!"
    })
    assert res.status_code == 200
    assert "access_token" in res.get_json()

def test_login_invalid_password(client):
    client.post("/api/auth/register", json={
        "email": "badpw@fittr.dev",
        "password": "Password123!"
    })
    res = client.post("/api/auth/login", json={
        "email": "badpw@fittr.dev",
        "password": "WrongPassword!"
    })
    assert res.status_code == 401
    assert res.get_json()["error"]["code"] == "INVALID_CREDENTIALS"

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

