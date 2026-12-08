import os
import logging
from flask import Flask, jsonify
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix
from app.config import Config, DEV_ONLY_SECRET_PREFIX
from app.models.base import db
from app.core.middleware import register_error_handlers
from app.services.s3_service import storage_service
from app.services.cache import cache
from app.cv.backend import status as cv_status, start_background_load as cv_start_background_load

def _add_missing_columns(conn, logger):
    """
    create_all() creates missing tables but never adds columns to tables that
    already exist. When a model gains a nullable column, add it here so an
    existing database (SQLite or Postgres) keeps working without a manual
    migration. Non-nullable columns are skipped and logged: those need a real
    migration with a default.
    """
    from sqlalchemy import inspect

    inspector = inspect(conn)
    existing_tables = set(inspector.get_table_names())
    for table in db.metadata.sorted_tables:
        if table.name not in existing_tables:
            continue
        existing_cols = {c["name"] for c in inspector.get_columns(table.name)}
        for col in table.columns:
            if col.name in existing_cols:
                continue
            if not col.nullable:
                logger.warning(f"Schema: {table.name}.{col.name} is missing and not nullable; add it manually.")
                continue
            col_type = col.type.compile(conn.dialect)
            conn.exec_driver_sql(f'ALTER TABLE {table.name} ADD COLUMN {col.name} {col_type}')
            logger.info(f"Schema: added column {table.name}.{col.name} ({col_type})")

# HS256 keys (JWT, signed media links, OAuth state) shorter than the hash
# output are brute-forceable; RFC 7518 3.2 asks for at least 32 bytes.
MIN_SECRET_BYTES = 32


def _require_production_secrets(app):
    """In production, refuse to start with a missing or dev-only secret."""
    if os.getenv("FLASK_ENV") != "production":
        return
    bad = [
        key for key in ("SECRET_KEY", "JWT_SECRET_KEY")
        if not app.config.get(key) or str(app.config[key]).startswith(DEV_ONLY_SECRET_PREFIX)
        or len(str(app.config[key]).encode("utf-8")) < MIN_SECRET_BYTES
    ]
    if bad:
        raise RuntimeError(
            f"Refusing to start in production: set {', '.join(bad)} in the environment "
            f"(at least {MIN_SECRET_BYTES} random bytes, e.g. python -c \"import secrets; print(secrets.token_urlsafe(48))\")."
        )

def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)
    _require_production_secrets(app)

    # Behind proxies we run (the DCISM server: Apache -> Next.js -> here),
    # take the visitor's address from the X-Forwarded-For entry the nearest
    # trusted proxy appended, never from what the visitor sent.
    hops = int(app.config.get("TRUSTED_PROXY_HOPS") or 0)
    if hops > 0:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=hops)

    # Configure structured logging
    logging.basicConfig(
        level=logging.INFO,
        format="[%(asctime)s] %(levelname)s in %(name)s: %(message)s"
    )

    # 1. CORS: Strictly restricted to frontend origins
    CORS(
        app,
        resources={r"/api/*": {"origins": app.config.get("ALLOWED_ORIGINS", ["http://localhost:3000"])}},
        supports_credentials=True,
        expose_headers=["Content-Type", "Authorization"]
    )

    # Security headers on every API response (Next.js adds its own to pages,
    # but proxied /api responses pass through without them). Personal JSON is
    # never cached; signed images may sit in the browser's private cache.
    @app.after_request
    def security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if response.mimetype == "application/json":
            response.headers.setdefault("Cache-Control", "no-store")
        elif response.mimetype.startswith("image/"):
            response.headers.setdefault("Cache-Control", "private, max-age=3600")
        return response

    # 2. Initialize Extensions
    db.init_app(app)
    storage_service.init_app(app)
    cache.init_app(app)
    register_error_handlers(app)
    from app.cli import register_cli
    register_cli(app)

    # 3. Register API Blueprints
    from app.api.auth import auth_bp
    from app.api.users import users_bp
    from app.api.items import items_bp
    from app.api.outfits import outfits_bp
    from app.api.weather import weather_bp
    from app.api.analytics import analytics_bp
    from app.api.capture import capture_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(items_bp)
    app.register_blueprint(outfits_bp)
    app.register_blueprint(weather_bp)
    app.register_blueprint(analytics_bp)
    app.register_blueprint(capture_bp)

    # 4. System Health Check Endpoint
    @app.route("/api/health", methods=["GET"])
    def health_check():
        return jsonify({
            "status": "healthy",
            "service": "fittr-api-gateway",
            "storage_mode": app.config.get("S3_STORAGE_MODE", "local"),
            "database": "connected",
            # Which CV backend uploads use, and why (check this before a demo).
            "cv": cv_status(app.config),
        }), 200

    # 5. Database Schema Initialization & Concurrency Safeguards
    with app.app_context():
        # Configure SQLite WAL mode and busy timeout for concurrent thread resilience
        try:
            import sqlite3
            from sqlalchemy import event

            @event.listens_for(db.engine, "connect")
            def set_sqlite_pragma(dbapi_connection, connection_record):
                if isinstance(dbapi_connection, sqlite3.Connection):
                    cursor = dbapi_connection.cursor()
                    try:
                        cursor.execute("PRAGMA journal_mode=WAL;")
                        cursor.execute("PRAGMA busy_timeout=5000;")
                    except Exception:
                        pass
                    finally:
                        cursor.close()
        except Exception as e:
            app.logger.warning(f"Could not register SQLite PRAGMA listener: {e}")

        # Every model must be imported before create_all() reads the metadata.
        from app.models import outfit as _outfit_models, preference as _preference_models  # noqa: F401
        from app.core.migrations import (backfill_item_status, backfill_placeholder_names, ensure_vector_index,
                                         migrate_outfit_item_ids)

        if "postgresql" in app.config.get("SQLALCHEMY_DATABASE_URI", ""):
            # Several processes start at once (gunicorn workers, the Celery worker)
            # and all run this on an empty database. A transaction-level advisory
            # lock makes them take turns, so only the first one creates the
            # pgvector extension and the tables; the rest find them already there.
            from sqlalchemy import text
            with db.engine.begin() as conn:
                conn.execute(text("SELECT pg_advisory_xact_lock(724011)"))
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
                db.metadata.create_all(bind=conn)
                _add_missing_columns(conn, app.logger)
                migrated_users = migrate_outfit_item_ids(conn, app.logger)
                backfill_placeholder_names(conn, app.logger)
                backfill_item_status(conn, app.logger)
                ensure_vector_index(conn, app.logger)
        else:
            db.create_all()
            with db.engine.begin() as conn:
                _add_missing_columns(conn, app.logger)
                migrated_users = migrate_outfit_item_ids(conn, app.logger)
                backfill_placeholder_names(conn, app.logger)
                backfill_item_status(conn, app.logger)

        if migrated_users:
            from app.tasks.preference import recompute_preference_vector
            for migrated_user in migrated_users:
                recompute_preference_vector(migrated_user)

    # 6. Load the CV models now, in the background: without Celery, uploads run
    # in this process's thread pool; with Celery, this process still needs
    # OpenFashionCLIP for the guided-capture type check (/api/capture/check).
    if app.config.get("CV_WARM_UP") and not app.config.get("TESTING"):
        cv_start_background_load(app.config)

    return app

