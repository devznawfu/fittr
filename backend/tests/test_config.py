import pytest

from app import create_app
from tests.conftest import TestConfig


class DevSecretConfig(TestConfig):
    SECRET_KEY = "dev-only-insecure-secret-key"


class MissingJwtSecretConfig(TestConfig):
    JWT_SECRET_KEY = ""


class ShortSecretConfig(TestConfig):
    JWT_SECRET_KEY = "too-short-to-be-safe"


@pytest.mark.parametrize("config_cls", [DevSecretConfig, MissingJwtSecretConfig, ShortSecretConfig])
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


import subprocess
import sys
from pathlib import Path


def _use_celery_with(env_value):
    env = {k: v for k, v in __import__("os").environ.items() if k != "USE_CELERY"}
    if env_value is not None:
        env["USE_CELERY"] = env_value
    out = subprocess.run(
        [sys.executable, "-c", "from app.config import Config; print(Config.USE_CELERY)"],
        cwd=Path(__file__).resolve().parent.parent, env=env, capture_output=True, text=True, check=True,
    )
    return out.stdout.strip()


@pytest.mark.parametrize("value, expected", [(None, "False"), ("true", "True"), ("1", "True"), ("false", "False")])
def test_use_celery_comes_from_the_environment(value, expected):
    # Without this switch every background job silently used the in-process
    # thread pool, even in Docker, and the Celery worker never got a task.
    assert _use_celery_with(value) == expected


def test_docker_backend_turns_celery_on():
    compose = (Path(__file__).resolve().parents[2] / "docker-compose.yml").read_text(encoding="utf-8")
    backend_block = compose.split("container_name: fittr-backend", 1)[1].split("container_name:", 1)[0]
    assert "USE_CELERY=true" in backend_block
