from typing import Optional
from pydantic import BaseModel, Field


class WeatherContext(BaseModel):
    """
    The ONE weather shape (CLAUDE.md section 7.2). Returned by /api/weather,
    stored on outfits.weather_context, and read by the recommendation engine.
    Field names must match end to end: the engine decides rain from
    `is_raining`, never from a guessed probability.
    """
    temperature: float = Field(..., description="Celsius, 1 decimal")
    condition: str = Field(..., description="WMO lookup: Clear, Partly Cloudy, Overcast, Fog, Drizzle, Rain, Snow, Thunderstorm, Fair")
    description: str
    precipitation_mm: float
    is_raining: bool
    wind_speed_kmh: float
    advice: str = Field(..., description="Display only")
    location: str = Field(..., description="Saved city name, else 'Current location'")
    latitude: float
    longitude: float
    fetched_at: str = Field(..., description="ISO-8601 UTC time we called the provider")
    is_stale: bool = Field(False, description="True only when serving the last-known reading because the provider failed")
    source: str = Field(..., description="open-meteo | openweathermap")


class GeocodeResult(BaseModel):
    name: str
    country: Optional[str] = None
    admin1: Optional[str] = None
    latitude: float
    longitude: float
