import pytest

from app import create_app
from tests.conftest import TestConfig


class DevSecretConfig(TestConfig):
    SECRET_KEY = "dev-only-insecure-secret-key"


class MissingJwtSecretConfig(TestConfig):
    JWT_SECRET_KEY = ""


@pytest.mark.parametrize("config_cls", [DevSecretConfig, MissingJwtSecretConfig])
def test_production_refuses_dev_or_missing_secrets(monkeypatch, config_cls):
    monkeypatch.setenv("FLASK_ENV", "production")
    with pytest.raises(RuntimeError, match="Refusing to start in production"):
        create_app(config_cls)


def test_production_starts_with_real_secrets(monkeypatch):
    monkeypatch.setenv("FLASK_ENV", "production")
    assert create_app(TestConfig) is not None


def test_dev_allows_dev_only_secrets(monkeypatch):
    monkeypatch.delenv("FLASK_ENV", raising=False)
    assert create_app(DevSecretConfig) is not None
