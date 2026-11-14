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
def auth_headers(client):
    """Creates a registered test user and returns authorization headers."""
    res = client.post("/api/auth/register", json={
        "email": "testuser@fittr.dev",
        "password": "Password123!",
        "name": "Test User"
    })
    token = res.get_json()["access_token"]
    return {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json"
    }
