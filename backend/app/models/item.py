import uuid
from datetime import datetime, timezone
from typing import Optional, List, Any
from sqlalchemy import String, Boolean, DateTime, ForeignKey, JSON, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import db, EmbeddingVector

def utc_now():
    return datetime.now(timezone.utc)

VALID_CATEGORIES = {"upperwear", "lowerwear", "footwear", "outerwear", "accessories"}

# CLAUDE.md section 5: an upload is `processing` until the CV pipeline ends it
# as `ready` or `failed`. Only ready pieces have a cut-out and an embedding,
# so only they are ever dressed (engine, reels, capsule planner).
PROCESSING, READY, FAILED = "processing", "ready", "failed"

class Item(db.Model):
    __tablename__ = "items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    subcategory: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    color: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    secondary_color: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)

    style_tags: Mapped[list] = mapped_column(JSON, default=list)
    season: Mapped[Optional[str]] = mapped_column(String(50), default="all-season")
    weather_suitability: Mapped[dict] = mapped_column(JSON, default=lambda: {
        "min_temp": 10,
        "max_temp": 30,
        "rain_safe": True
    })

    # Object storage keys
    raw_image_key: Mapped[str] = mapped_column(String(500), nullable=False)
    processed_image_key: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    # OpenFashionCLIP 512-dim embedding
    embedding: Mapped[Optional[List[float]]] = mapped_column(EmbeddingVector(512), nullable=True)

    # Which CV backend tagged and embedded this item: "sam2+openfashionclip" or
    # "heuristic" (NULL on rows from before Phase 4 = heuristic). Embeddings
    # from different backends are never compared.
    cv_backend: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)

    # Guided capture type (top, jacket, pants, ... CLAUDE.md 10.1) when the photo
    # came through the capture flow; NULL for a plain upload.
    capture_type: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)

    # processing | ready | failed. Nullable only so the startup schema step can
    # add it to an existing table; backfill_item_status() fills old rows.
    status: Mapped[Optional[str]] = mapped_column(String(20), default=READY, index=True, nullable=True)

    # Needs review flag (indicated by status dot in wardrobe grid)
    needs_review: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    # Wear Tracking & Analytics
    wear_count: Mapped[int] = mapped_column(Integer, default=0, index=True)
    last_worn_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def primary_color(self) -> str:
        return self.color or ""

    @property
    def image_url(self) -> Optional[str]:
        """Signed, expiring link to the cut-out (or the raw photo). The media
        endpoint refuses unsigned links, so analytics and capsules need this."""
        key = self.processed_image_key or self.raw_image_key
        if not key:
            return None
        from app.services.s3_service import storage_service  # avoid an import cycle
        return storage_service.generate_signed_url(key)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    # Relationships
    user = relationship("User", back_populates="items")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)

    @classmethod
    def ready_for(cls, user_id: str):
        """The user's pieces that can be dressed (tagged, cut out, embedded)."""
        return cls.query.filter_by(user_id=user_id, status=READY)

    def to_dict(self, get_signed_url_fn=None) -> dict:
        raw_url = None
        processed_url = None
        if get_signed_url_fn:
            if self.raw_image_key:
                raw_url = get_signed_url_fn(self.raw_image_key)
            if self.processed_image_key:
                processed_url = get_signed_url_fn(self.processed_image_key)
        else:
            raw_url = f"/api/items/media/{self.raw_image_key}" if self.raw_image_key else None
            processed_url = f"/api/items/media/{self.processed_image_key}" if self.processed_image_key else None

        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "category": self.category,
            "subcategory": self.subcategory,
            "color": self.color,
            "secondary_color": self.secondary_color,
            "style_tags": self.style_tags or [],
            "season": self.season,
            "weather_suitability": self.weather_suitability or {},
            "raw_image_key": self.raw_image_key,
            "processed_image_key": self.processed_image_key,
            "raw_image_url": raw_url,
            "processed_image_url": processed_url or raw_url,
            "display_image_url": processed_url or raw_url,
            "has_embedding": bool(self.embedding),
            "cv_backend": self.cv_backend or "heuristic",
            "capture_type": self.capture_type,
            "needs_review": self.needs_review,
            "status": self.status or READY,
            "wear_count": self.wear_count or 0,
            "last_worn_at": self.last_worn_at.isoformat() if self.last_worn_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

