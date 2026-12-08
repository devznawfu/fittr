import uuid
from datetime import datetime, timezone
from typing import Any, List, Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import db


def utc_now():
    return datetime.now(timezone.utc)


# Head-to-toe display order (CLAUDE.md section 3 item 5).
SLOT_ORDER = ("accessory", "outerwear", "top", "bottom", "footwear")
CATEGORY_TO_SLOT = {
    "upperwear": "top",
    "lowerwear": "bottom",
    "footwear": "footwear",
    "outerwear": "outerwear",
    "accessories": "accessory",
}
FEEDBACK_ACTIONS = ("accept", "reject", "worn")
# outfits.status keeps only the latest action, in the form the UI already shows.
ACTION_TO_STATUS = {"accept": "accepted", "reject": "rejected", "worn": "worn"}


def slot_for_category(category: Optional[str]) -> str:
    return CATEGORY_TO_SLOT.get((category or "").lower(), "top")


class Outfit(db.Model):
    __tablename__ = "outfits"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)

    name: Mapped[str] = mapped_column(String(120), default="Suggested Outfit")
    # A name the user gave the outfit (PATCH /api/outfits/<id>). NULL = none:
    # the screens then describe it by its pieces. Added on startup to old tables.
    custom_name: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    weather_context: Mapped[dict] = mapped_column(JSON, default=dict)
    occasion: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    # Section 8 score of the winning combination, and its breakdown (color,
    # weather, taste, penalties) for the score receipt. NULL on old outfits.
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    metrics: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)

    # Latest feedback only: generated -> accepted / rejected / worn. The full
    # history is the outfit_feedback log.
    status: Mapped[str] = mapped_column(String(20), default="generated", index=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    feedback_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="outfits")
    pieces = relationship("OutfitItem", back_populates="outfit", cascade="all, delete-orphan", lazy="selectin")
    feedback = relationship("OutfitFeedback", back_populates="outfit", cascade="all, delete-orphan")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)

    def ordered_pieces(self) -> List["OutfitItem"]:
        rank = {slot: i for i, slot in enumerate(SLOT_ORDER)}
        return sorted(self.pieces, key=lambda p: rank.get(p.slot, len(SLOT_ORDER)))

    @property
    def item_ids(self) -> List[str]:
        return [p.item_id for p in self.ordered_pieces()]

    def to_dict(self, items_lookup: Optional[dict] = None) -> dict:
        resolved_items = []
        for piece in self.ordered_pieces():
            if items_lookup and piece.item_id in items_lookup:
                resolved_items.append({**items_lookup[piece.item_id], "slot": piece.slot})

        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "custom_name": self.custom_name,
            "item_ids": self.item_ids,
            "items": resolved_items,
            "score": self.score,
            "metrics": self.metrics,
            "weather_context": self.weather_context or {},
            "occasion": self.occasion,
            "status": self.status,
            "is_favorite": self.is_favorite,
            "feedback_notes": self.feedback_notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class OutfitItem(db.Model):
    """One garment in an outfit, with the slot it fills (replaces outfits.item_ids)."""
    __tablename__ = "outfit_items"

    outfit_id: Mapped[str] = mapped_column(String(36), ForeignKey("outfits.id", ondelete="CASCADE"), primary_key=True)
    item_id: Mapped[str] = mapped_column(String(36), ForeignKey("items.id", ondelete="CASCADE"), primary_key=True, index=True)
    slot: Mapped[str] = mapped_column(String(20), nullable=False)

    outfit = relationship("Outfit", back_populates="pieces")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)


class OutfitFeedback(db.Model):
    """Append-only feedback log. The unique (outfit_id, action) constraint makes
    a retried request a no-op (CLAUDE.md section 6: idempotent per outfit and action)."""
    __tablename__ = "outfit_feedback"
    __table_args__ = (
        UniqueConstraint("outfit_id", "action", name="uq_outfit_feedback_outfit_action"),
        Index("ix_outfit_feedback_user_action", "user_id", "action"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    outfit_id: Mapped[str] = mapped_column(String(36), ForeignKey("outfits.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    action: Mapped[str] = mapped_column(String(10), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    outfit = relationship("Outfit", back_populates="feedback")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
