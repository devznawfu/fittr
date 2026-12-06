from typing import Optional, Dict, Any
from pydantic import BaseModel, Field

class HomeLocationSchema(BaseModel):
    """A city picked from /api/weather/geocode results."""
    name: str = Field(..., min_length=1, max_length=120)
    country: Optional[str] = Field(None, max_length=120)
    admin1: Optional[str] = Field(None, max_length=120)
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)

class UserUpdateSchema(BaseModel):
    name: Optional[str] = Field(None, max_length=120)
    avatar_url: Optional[str] = Field(None, max_length=500)
    # Send an object to save a city, or null to clear it (go back to device location).
    home_location: Optional[HomeLocationSchema] = None

class OnboardingSchema(BaseModel):
    body_type: str = Field(..., description="E.g. rectangle, pear, hourglass, inverted-triangle, athletic")
    style_preference: str = Field(..., description="E.g. minimalist, streetwear, casual, classic, vintage")
    sizes: Dict[str, Any] = Field(default_factory=dict, description="E.g. {'tops': 'M', 'bottoms': '32', 'shoes': '10'}")

