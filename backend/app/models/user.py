import uuid
from datetime import datetime, timezone
from typing import Any
from sqlalchemy import Integer, String, Boolean, DateTime, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import db

def utc_now():
    return datetime.now(timezone.utc)

class User(db.Model):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    google_id: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(120), nullable=True)
    avatar_url: Mapped[str] = mapped_column(String(500), nullable=True)

    # Onboarding & Style preferences
    body_type: Mapped[str] = mapped_column(String(50), nullable=True)
    style_preference: Mapped[str] = mapped_column(String(100), nullable=True)
    sizes: Mapped[dict] = mapped_column(JSON, default=dict)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, default=False)

    # Saved weather location chosen in Settings (manual-city fallback):
    # {"name", "country", "admin1", "latitude", "longitude"}. When set, it is
    # used instead of the device's location.
    home_location: Mapped[dict] = mapped_column(JSON, nullable=True)

    # Bumped on sign-out: every refresh token carries the version it was
    # issued at, so sign-out revokes all of them (NULL = 0).
    token_version: Mapped[int] = mapped_column(Integer, nullable=True, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    # Relationships
    items = relationship("Item", back_populates="user", cascade="all, delete-orphan", passive_deletes=True)
    outfits = relationship("Outfit", back_populates="user", cascade="all, delete-orphan", passive_deletes=True)
    jobs = relationship("AsyncJob", back_populates="user", cascade="all, delete-orphan", passive_deletes=True)

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)

    def to_dict(self, include_sensitive: bool = False) -> dict:
        data = {
            "id": self.id,
            "email": self.email,
            "name": self.name or (self.email.split("@")[0] if self.email else "User"),
            "avatar_url": self.avatar_url,
            "body_type": self.body_type,
            "style_preference": self.style_preference,
            "sizes": self.sizes or {},
            "onboarding_completed": self.onboarding_completed,
            "home_location": self.home_location,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_sensitive:
            data["google_connected"] = bool(self.google_id)
        return data

