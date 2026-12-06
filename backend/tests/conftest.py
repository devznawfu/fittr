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
