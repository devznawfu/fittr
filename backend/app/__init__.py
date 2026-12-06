import os
import logging
from flask import Flask, jsonify
from flask_cors import CORS
from app.config import Config, DEV_ONLY_SECRET_PREFIX
from app.models.base import db
from app.core.middleware import register_error_handlers
from app.services.s3_service import storage_service

def _require_production_secrets(app):
    """In production, refuse to start with a missing or dev-only secret."""
    if os.getenv("FLASK_ENV") != "production":
        return
    bad = [
        key for key in ("SECRET_KEY", "JWT_SECRET_KEY")
        if not app.config.get(key) or str(app.config[key]).startswith(DEV_ONLY_SECRET_PREFIX)
    ]
    if bad:
        raise RuntimeError(
            f"Refusing to start in production: set {', '.join(bad)} in the environment."
        )

def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)
    _require_production_secrets(app)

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

    # 2. Initialize Extensions
    db.init_app(app)
    storage_service.init_app(app)
    register_error_handlers(app)

    # 3. Register API Blueprints
    from app.api.auth import auth_bp
    from app.api.users import users_bp
    from app.api.items import items_bp
    from app.api.outfits import outfits_bp
    from app.api.weather import weather_bp
    from app.api.analytics import analytics_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(items_bp)
    app.register_blueprint(outfits_bp)
    app.register_blueprint(weather_bp)
    app.register_blueprint(analytics_bp)

    # 4. System Health Check Endpoint
    @app.route("/api/health", methods=["GET"])
    def health_check():
        return jsonify({
            "status": "healthy",
            "service": "fittr-api-gateway",
            "storage_mode": app.config.get("S3_STORAGE_MODE", "local"),
            "database": "connected"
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
        else:
            db.create_all()

        # Auto-migrate SQLite schema if new model columns were introduced in development
        if "sqlite" in app.config.get("SQLALCHEMY_DATABASE_URI", ""):
            try:
                from sqlalchemy import text
                for table_name, table in db.metadata.tables.items():
                    res = db.session.execute(text(f"PRAGMA table_info({table_name});")).fetchall()
                    existing_cols = {row[1] for row in res}
                    for col in table.columns:
                        if col.name not in existing_cols:
                            col_type = col.type.compile(db.engine.dialect)
                            db.session.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col.name} {col_type};"))
                db.session.commit()
            except Exception as e:
                db.session.rollback()
                app.logger.warning(f"SQLite auto-migration notice: {e}")

    return app

