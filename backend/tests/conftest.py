import os
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest
from app import create_app
from app.config import Config
from app.models.base import db

import tempfile

test_upload_dir = tempfile.mkdtemp(prefix="fittr_test_")

class TestConfig(Config):
    TESTING = True
    DATABASE_URL = "sqlite:///:memory:"
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SECRET_KEY = "test-secret-key"
    JWT_SECRET_KEY = "test-jwt-secret-key"
    S3_STORAGE_MODE = "local"
    LOCAL_UPLOAD_DIR = test_upload_dir
    RATELIMIT_AUTH = "1000/minute"
    RATELIMIT_UPLOADS = "1000/minute"
    RATELIMIT_DEFAULT = "1000/minute"
    # Google sign-in is off unless a test turns it on (see the google_env fixture
    # in test_auth.py), so a developer's real .env never leaks into tests.
    GOOGLE_CLIENT_ID = ""
    GOOGLE_CLIENT_SECRET = ""
    GOOGLE_REDIRECT_URI = "http://localhost:3000/auth/callback"

@pytest.fixture
def app():
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.drop_all()

@pytest.fixture
def client(app):
    return app.test_client()

@pytest.fixture
def make_auth_headers(app):
    """Factory: creates a user row directly (sign-in is Google-only, so there is
    no register endpoint) and returns bearer headers for that user."""
    from app.models.user import User
    from app.core.security import create_access_token

    def _make(email="testuser@fittr.dev", name="Test User"):
        user = User(email=email, name=name, google_id=f"google-sub-{email}")
        db.session.add(user)
        db.session.commit()
        token = create_access_token(user.id, user.email)
        return {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }

    return _make

@pytest.fixture
def auth_headers(make_auth_headers):
    """Bearer headers for the default test user."""
    return make_auth_headers()


# ---------------------------------------------------------------------------
# Weather providers are stubbed for every test: no test touches the network.
# ---------------------------------------------------------------------------

class FakeHTTPResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload if payload is not None else {}

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


def open_meteo_payload(temperature=24.3, weather_code=0, precipitation=0.0, wind=9.84):
    return {"current": {
        "time": "2026-12-06T11:00", "temperature_2m": temperature, "weather_code": weather_code,
        "precipitation": precipitation, "wind_speed_10m": wind,
    }}


class WeatherStub:
    """Controls the fake providers. Set `.forecast` / `.geocode` to a
    FakeHTTPResponse or an exception; `.calls` records (url, params)."""

    def __init__(self):
        self.forecast = FakeHTTPResponse(200, open_meteo_payload())
        self.geocode = FakeHTTPResponse(200, {"results": []})
        self.calls = []

    def forecast_calls(self):
        return [c for c in self.calls if "geocoding" not in c[0]]

    def __call__(self, url, params=None, timeout=None, **kwargs):
        assert timeout == 5, "provider calls must use the 5 s timeout"
        self.calls.append((url, params or {}))
        resp = self.geocode if "geocoding" in url else self.forecast
        if isinstance(resp, Exception):
            raise resp
        return resp


@pytest.fixture(autouse=True)
def weather_stub(monkeypatch):
    from app.services import weather_service

    stub = WeatherStub()
    monkeypatch.setattr(weather_service.requests, "get", stub)
    return stub


CEBU_LOCATION = {"name": "Cebu City", "country": "Philippines", "admin1": "Central Visayas",
                 "latitude": 10.31672, "longitude": 123.89071}
