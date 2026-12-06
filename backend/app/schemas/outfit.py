from typing import Optional, Dict, Any, List, Literal
from pydantic import BaseModel, Field

class OutfitGenerateSchema(BaseModel):
    # The server fetches the weather itself (CLAUDE.md section 6), so the
    # client cannot send fake weather. It may send its device coordinates;
    # without them the user's saved city is used. A `weather` field in the
    # body is ignored.
    lat: Optional[float] = None
    lon: Optional[float] = None
    occasion: Optional[str] = Field("casual", description="casual, smart casual, work/school, formal, athletic")
    preferred_category: Optional[str] = None
    preferred_color: Optional[str] = None

class OutfitFeedbackSchema(BaseModel):
    # CLAUDE.md section 6: {action: "accept" | "reject" | "worn"}.
    action: Literal["accept", "reject", "worn"]
    feedback_notes: Optional[str] = Field(None, max_length=1000)

class OutfitFavoriteSchema(BaseModel):
    is_favorite: Optional[bool] = None

class DayForecastSchema(BaseModel):
    day: int = Field(..., ge=1, le=14)
    temperature: float = Field(20.0, description="Temperature in Celsius")
    condition: Optional[str] = "Clear"
    is_raining: bool = False

class CapsuleGenerateSchema(BaseModel):
    days: int = Field(3, ge=2, le=14, description="Trip duration in days (2 to 14)")
    occasion: Optional[str] = Field("casual", description="casual, work, travel, formal")
    forecast: Optional[List[DayForecastSchema]] = None
