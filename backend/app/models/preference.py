from datetime import datetime, timezone
from typing import Any, List, Optional

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import EmbeddingVector, db


def utc_now():
    return datetime.now(timezone.utc)


class UserPreferenceVector(db.Model):
    """The user's taste vector (CLAUDE.md section 8): the normalized weighted mean
    of the embeddings of accepted (1.0) and worn (1.5) items. No row = cold start."""
    __tablename__ = "user_preference_vector"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    vector: Mapped[List[float]] = mapped_column(EmbeddingVector(512), nullable=False)
    # The embedding space the vector lives in (same values as items.cv_backend).
    cv_backend: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
