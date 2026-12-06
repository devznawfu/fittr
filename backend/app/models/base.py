import json
from datetime import datetime
from typing import Any, List, Optional
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import TypeDecorator, Text
from sqlalchemy.orm import DeclarativeBase

class Base(DeclarativeBase):
    pass

db = SQLAlchemy(model_class=Base)

class EmbeddingVector(TypeDecorator):
    """
    Dual-mode embedding type:
    Uses PostgreSQL pgvector Vector(dim) when running on PostgreSQL with pgvector,
    and falls back to JSON-serialized Text storage for SQLite / local testing.
    """
    impl = Text
    cache_ok = True

    def __init__(self, dim: int = 512, *args: Any, **kwargs: Any):
        super().__init__(*args, **kwargs)
        self.dim = dim

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            try:
                from pgvector.sqlalchemy import Vector
                return dialect.type_descriptor(Vector(self.dim))
            except ImportError:
                return dialect.type_descriptor(Text())
        return dialect.type_descriptor(Text())

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, (list, tuple)):
            if dialect.name == "postgresql":
                try:
                    import pgvector
                    return value
                except ImportError:
                    return json.dumps(list(value))
            return json.dumps(list(value))
        return value

    def process_result_value(self, value, dialect) -> Optional[List[float]]:
        if value is None:
            return None
        if hasattr(value, "tolist"):
            # pgvector returns a numpy array on Postgres; callers expect List[float].
            value = value.tolist()
        if isinstance(value, (list, tuple)):
            return [float(x) for x in value]
        if isinstance(value, str):
            try:
                # Could be "[0.1, 0.2]" string from pgvector or JSON
                cleaned = value.strip()
                if cleaned.startswith("[") and cleaned.endswith("]"):
                    return [float(x.strip()) for x in cleaned[1:-1].split(",") if x.strip()]
                return json.loads(value)
            except Exception:
                return None
        return value

