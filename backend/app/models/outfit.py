import uuid
from datetime import datetime, timezone
from typing import Optional, List, Any
from sqlalchemy import String, Boolean, DateTime, ForeignKey, JSON, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import db

def utc_now():
    return datetime.now(timezone.utc)

class Outfit(db.Model):
    __tablename__ = "outfits"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)

    name: Mapped[str] = mapped_column(String(120), default="Suggested Outfit")
    item_ids: Mapped[List[str]] = mapped_column(JSON, default=list)  # list of item UUIDs

    weather_context: Mapped[dict] = mapped_column(JSON, default=dict)
    occasion: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    # Status: generated -> accepted / rejected / worn
    status: Mapped[str] = mapped_column(String(20), default="generated", index=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    feedback_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    # Relationships
    user = relationship("User", back_populates="outfits")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)

    def to_dict(self, items_lookup: dict = None) -> dict:
        resolved_items = []
        if items_lookup:
            for item_id in (self.item_ids or []):
                if item_id in items_lookup:
                    resolved_items.append(items_lookup[item_id])

        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "item_ids": self.item_ids or [],
            "items": resolved_items,
            "weather_context": self.weather_context or {},
            "occasion": self.occasion,
            "status": self.status,
            "is_favorite": self.is_favorite,
            "feedback_notes": self.feedback_notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

