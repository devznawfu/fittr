from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field

class WeatherContextSchema(BaseModel):
    temperature: float = Field(..., description="Temperature in Celsius")
    condition: Optional[str] = Field("Clear", description="Weather condition description")
    rain_probability: Optional[float] = Field(0.0)
    wind_speed: Optional[float] = Field(5.0)

class OutfitGenerateSchema(BaseModel):
    weather: Optional[WeatherContextSchema] = None
    occasion: Optional[str] = Field("casual", description="casual, smart casual, work/school, formal, athletic")
    preferred_category: Optional[str] = None
    preferred_color: Optional[str] = None

class OutfitFeedbackSchema(BaseModel):
    status: str = Field(..., description="'accepted' | 'rejected' | 'worn'")
    feedback_notes: Optional[str] = None

class OutfitFavoriteSchema(BaseModel):
    is_favorite: Optional[bool] = None

class DayForecastSchema(BaseModel):
    day: int = Field(..., ge=1, le=14)
    temperature: float = Field(20.0, description="Temperature in Celsius")
    condition: Optional[str] = "Clear"
    rain_probability: Optional[float] = 0.0

class CapsuleGenerateSchema(BaseModel):
    days: int = Field(3, ge=2, le=14, description="Trip duration in days (2 to 14)")
    occasion: Optional[str] = Field("casual", description="casual, work, travel, formal")
    forecast: Optional[List[DayForecastSchema]] = None
