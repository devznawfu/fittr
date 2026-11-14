import uuid
from datetime import datetime, timezone
from typing import Optional, List, Any
from sqlalchemy import String, Integer, DateTime, ForeignKey, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import db

def utc_now():
    return datetime.now(timezone.utc)

class Capsule(db.Model):
    __tablename__ = "capsules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)

    name: Mapped[str] = mapped_column(String(120), default="Capsule Wardrobe")
    days: Mapped[int] = mapped_column(Integer, default=3)
    occasion: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    item_ids: Mapped[List[str]] = mapped_column(JSON, default=list)
    schedule: Mapped[List[dict]] = mapped_column(JSON, default=list)
    manifest: Mapped[List[dict]] = mapped_column(JSON, default=list)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", backref="capsules")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)

    def to_dict(self, items_lookup: dict = None) -> dict:
        resolved_manifest = []
        if items_lookup:
            for item_id in (self.item_ids or []):
                if item_id in items_lookup:
                    resolved_manifest.append(items_lookup[item_id])
                else:
                    resolved_manifest.append({"id": item_id})
        else:
            resolved_manifest = self.manifest or []

        resolved_schedule = []
        for day_plan in (self.schedule or []):
            day_copy = dict(day_plan)
            if items_lookup and "item_ids" in day_copy:
                day_copy["items"] = [items_lookup[i_id] for i_id in day_copy["item_ids"] if i_id in items_lookup]
            resolved_schedule.append(day_copy)

        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "days": self.days,
            "occasion": self.occasion,
            "total_garments": len(self.item_ids or []),
            "item_ids": self.item_ids or [],
            "packing_manifest": resolved_manifest,
            "schedule": resolved_schedule,
            "metrics": self.metrics or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

