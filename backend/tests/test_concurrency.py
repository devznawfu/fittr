import os
import tempfile
import sqlite3
from sqlalchemy import text
from app import create_app
from app.config import Config
from app.models.base import db

def test_sqlite_pragmas_applied():
    """Verify SQLite connections apply busy_timeout and WAL mode on file databases."""
    temp_dir = tempfile.mkdtemp()
    db_path = os.path.join(temp_dir, "test_wal.db")
    
    class FileDbConfig(Config):
        TESTING = True
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{db_path}"
        SECRET_KEY = "test"
        JWT_SECRET_KEY = "test"

    test_app = create_app(FileDbConfig)
    with test_app.app_context():
        # Execute query to verify PRAGMA settings
        result = db.session.execute(text("PRAGMA busy_timeout;")).scalar()
        assert result == 5000

        journal_mode = db.session.execute(text("PRAGMA journal_mode;")).scalar()
        assert journal_mode.lower() == "wal"

        db.session.remove()

