import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

IS_PRODUCTION = os.getenv("FLASK_ENV") == "production"

# Secrets come from the environment (CLAUDE.md section 11). These fallbacks
# exist only so local dev runs with zero setup; they are never used in
# production: create_app() refuses to start if a secret is missing or still
# starts with "dev-only-".
DEV_ONLY_SECRET_PREFIX = "dev-only-"
_DEV_SECRET_KEY = DEV_ONLY_SECRET_PREFIX + "insecure-secret-key"
_DEV_JWT_SECRET_KEY = DEV_ONLY_SECRET_PREFIX + "insecure-jwt-secret-key"

class Config:
    SECRET_KEY = os.getenv("SECRET_KEY") or ("" if IS_PRODUCTION else _DEV_SECRET_KEY)
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or ("" if IS_PRODUCTION else _DEV_JWT_SECRET_KEY)
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=int(os.getenv("JWT_ACCESS_EXPIRES_MINUTES", "15")))
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=int(os.getenv("JWT_REFRESH_EXPIRES_DAYS", "7")))

    # Database configuration: PostgreSQL with pgvector support
    # Fallback to local SQLite file for development without Docker
    DATABASE_URL = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{BASE_DIR / 'fittr.db'}"
    )
    # Fix potential postgres:// to postgresql:// for SQLAlchemy
    if DATABASE_URL.startswith("postgres://"):
        DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

    SQLALCHEMY_DATABASE_URI = DATABASE_URL
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
    } if "sqlite" not in DATABASE_URL else {}

    # Redis & Celery
    REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", REDIS_URL)
    CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", REDIS_URL)
    # Send background jobs (CV pipeline, preference update) to the Celery queue.
    # Off by default so a laptop without Redis uses the local thread pool;
    # docker-compose turns it on for the backend.
    USE_CELERY = os.getenv("USE_CELERY", "false").strip().lower() in ("1", "true", "yes")
    # Response cache (weather): "redis" in Docker, in-memory otherwise.
    CACHE_BACKEND = os.getenv("CACHE_BACKEND", "memory")

    # CORS
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")
    ALLOWED_ORIGINS = [
        origin.strip() for origin in os.getenv("ALLOWED_ORIGINS", f"{FRONTEND_URL},http://127.0.0.1:3000").split(",")
    ]

    # Object Storage: S3 or Local Fallback
    S3_STORAGE_MODE = os.getenv("S3_STORAGE_MODE", "local").lower()  # 's3' or 'local'
    S3_BUCKET_NAME = os.getenv("S3_BUCKET_NAME", "fittr-garment-storage")
    AWS_ACCESS_KEY_ID = os.getenv("AWS_ACCESS_KEY_ID", "")
    AWS_SECRET_ACCESS_KEY = os.getenv("AWS_SECRET_ACCESS_KEY", "")
    AWS_REGION = os.getenv("AWS_REGION", "us-east-1")
    S3_ENDPOINT_URL = os.getenv("S3_ENDPOINT_URL", None)  # For MinIO or LocalStack
    # e.g. "AES256" on a store that has server-side encryption keys; leave unset
    # for the docker MinIO, which has no KMS and rejects the header.
    S3_SERVER_SIDE_ENCRYPTION = os.getenv("S3_SERVER_SIDE_ENCRYPTION", "").strip()
    LOCAL_UPLOAD_DIR = Path(os.getenv("LOCAL_UPLOAD_DIR", BASE_DIR / "uploads"))

    # File Upload Guard Constraints
    MAX_CONTENT_LENGTH = 10 * 1024 * 1024  # 10 MB maximum upload
    ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}
    ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
    # Most garments one account may hold (keeps one user from filling the disk).
    MAX_ITEMS_PER_USER = int(os.getenv("MAX_ITEMS_PER_USER") or 300)
    # A CV job nobody has touched for this long is failed when polled (worker
    # down, or the API restarted mid-job); the raw photo is kept.
    JOB_STALE_MINUTES = int(os.getenv("JOB_STALE_MINUTES") or 15)
    MIN_IMAGE_DIMENSION = 150
    MAX_IMAGE_DIMENSION = 6000

    # Google OAuth
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
    GOOGLE_REDIRECT_URI = os.getenv(
        "GOOGLE_REDIRECT_URI",
        "http://localhost:3000/auth/callback"
    )

    # Weather API: OpenWeatherMap or Open-Meteo
    WEATHER_API_KEY = os.getenv("WEATHER_API_KEY", "")
    WEATHER_API_PROVIDER = os.getenv("WEATHER_API_PROVIDER", "open-meteo")  # default open-meteo requires no key

    # Computer vision (CLAUDE.md section 3.4, openspec/changes/archive/2026-12-06-real-cv-models).
    # auto: SAM2 + OpenFashionCLIP when they load, else the labelled stand-in.
    CV_BACKEND = os.getenv("CV_BACKEND", "auto").strip().lower()
    CV_MODEL_DIR = Path(os.getenv("CV_MODEL_DIR", BASE_DIR / "cv_weights"))
    CV_DEVICE = os.getenv("CV_DEVICE", "").strip()  # "cpu" / "cuda"; empty = cuda if available
    # Load the models at start (worker or local pool) instead of on the first upload.
    CV_WARM_UP = os.getenv("CV_WARM_UP", "true").strip().lower() in ("1", "true", "yes")

    # How many proxies in front of the API we run and trust to append the
    # visitor's address to X-Forwarded-For. 0 (default): ignore the header and
    # use the connecting address. 1 on the DCISM server, where Apache appends
    # it (Next.js passes the header through unchanged). Never more than the
    # proxies really there: a higher number lets visitors pick their address.
    TRUSTED_PROXY_HOPS = int(os.getenv("TRUSTED_PROXY_HOPS") or 0)

    # Rate Limiting
    RATELIMIT_AUTH = os.getenv("RATELIMIT_AUTH", "15/minute")
    RATELIMIT_UPLOADS = os.getenv("RATELIMIT_UPLOADS", "20/minute")
    # Per signed-in user, on every JWT route (the upload screen polls each job
    # every 1.5 s, so leave room for a few uploads at once).
    RATELIMIT_DEFAULT = os.getenv("RATELIMIT_DEFAULT", "300/minute")

