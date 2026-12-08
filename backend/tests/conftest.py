import os
import sys
from pathlib import Path

# Add backend directory to sys.path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

import pytest


def pytest_configure(config):
    config.addinivalue_line("markers", "models: uses the real SAM2 + OpenFashionCLIP weights (skipped if absent)")
from app import create_app
from app.config import Config
from app.models.base import db

import tempfile

test_upload_dir = tempfile.mkdtemp(prefix="fittr_test_")

class TestConfig(Config):
    TESTING = True
    DATABASE_URL = "sqlite:///:memory:"
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    SECRET_KEY = "test-secret-key-0123456789abcdef-0123"
    JWT_SECRET_KEY = "test-jwt-secret-key-0123456789abcdef"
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
    # The default suite runs on the stand-in (fast, deterministic). Real-model
    # tests are marked `models` and use the weights when they are present.
    CV_BACKEND = "heuristic"
    CV_WARM_UP = False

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


# ---------------------------------------------------------------------------
# Wardrobe helpers: build users, items and outfits directly (no CV pipeline).
# ---------------------------------------------------------------------------
import itertools

_item_counter = itertools.count()


def unit(index, dim=512):
    """A one-hot embedding: handy for predictable cosine similarities."""
    vec = [0.0] * dim
    vec[index] = 1.0
    return vec


def make_user(email="engine@fittr.dev", style=None):
    from app.models.user import User
    user = User(email=email, name="Engine Test", google_id=f"google-sub-{email}", style_preference=style)
    db.session.add(user)
    db.session.commit()
    return user


def make_item(user, category, color="black", lo=10, hi=30, rain_safe=True, emb=None, tags=None, cv_backend=None):
    from app.models.item import Item
    n = next(_item_counter)
    item = Item(
        user_id=user.id, name=f"{color} {category} {n}", category=category, color=color,
        raw_image_key=f"raw/{user.id}/{n}.png",
        weather_suitability={"min_temp": lo, "max_temp": hi, "rain_safe": rain_safe},
        embedding=emb, style_tags=tags or [], cv_backend=cv_backend,
    )
    db.session.add(item)
    db.session.commit()
    return item


def make_outfit(user, items, created_at=None, status="generated"):
    from app.models.outfit import Outfit, OutfitItem, slot_for_category
    outfit = Outfit(user_id=user.id, name="Test outfit", weather_context={}, status=status)
    if created_at is not None:
        outfit.created_at = created_at
    for item in items:
        outfit.pieces.append(OutfitItem(item_id=item.id, slot=slot_for_category(item.category)))
    db.session.add(outfit)
    db.session.commit()
    return outfit
