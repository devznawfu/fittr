from typing import Optional, Dict, Any, List, Literal
from pydantic import BaseModel, Field

Slot = Literal["top", "bottom", "footwear", "outerwear", "accessory"]


class OutfitGenerateSchema(BaseModel):
    # The server fetches the weather itself (CLAUDE.md section 6), so the
    # client cannot send fake weather. It may send its device coordinates;
    # without them the user's saved city is used. A `weather` field in the
    # body is ignored.
    lat: Optional[float] = None
    lon: Optional[float] = None
    occasion: Optional[str] = Field("casual", description="casual, smart casual, work/school, formal, athletic")
    # The issue reels: slot -> one of the user's item ids, kept through the
    # spin. An optional slot (outerwear, accessory, footwear) may be null to
    # keep it empty; locking every slot the look has saves exactly that look.
    locked: Optional[Dict[Slot, Optional[str]]] = None


class OutfitScoreSchema(BaseModel):
    """A look the user built on the reels: slot -> item id. Scored, not saved."""
    items: Dict[Slot, str] = Field(..., min_length=1)
    lat: Optional[float] = None
    lon: Optional[float] = None

class OutfitFeedbackSchema(BaseModel):
    # CLAUDE.md section 6: {action: "accept" | "reject" | "worn"}.
    action: Literal["accept", "reject", "worn"]
    feedback_notes: Optional[str] = Field(None, max_length=1000)

class OutfitRenameSchema(BaseModel):
    # The user's own name for an outfit; blank or null clears it.
    custom_name: Optional[str] = Field(None, max_length=60)

class OutfitFavoriteSchema(BaseModel):
    is_favorite: Optional[bool] = None

class DayForecastSchema(BaseModel):
    day: int = Field(..., ge=1, le=14)
    temperature: float = Field(20.0, description="Temperature in Celsius")
    condition: Optional[str] = "Clear"
    is_raining: bool = False
    # What the day is for (trip planner). None = the trip's occasion.
    occasion: Optional[Literal["casual", "travel", "work", "formal"]] = None

class CapsuleGenerateSchema(BaseModel):
    days: int = Field(3, ge=2, le=14, description="Trip duration in days (2 to 14)")
    occasion: Optional[str] = Field("casual", description="casual, work, travel, formal")
    forecast: Optional[List[DayForecastSchema]] = None
