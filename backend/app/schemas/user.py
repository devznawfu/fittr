from typing import Optional, Dict, Any
from pydantic import BaseModel, Field

class UserUpdateSchema(BaseModel):
    name: Optional[str] = Field(None, max_length=120)
    avatar_url: Optional[str] = Field(None, max_length=500)

class OnboardingSchema(BaseModel):
    body_type: str = Field(..., description="E.g. rectangle, pear, hourglass, inverted-triangle, athletic")
    style_preference: str = Field(..., description="E.g. minimalist, streetwear, casual, classic, vintage")
    sizes: Dict[str, Any] = Field(default_factory=dict, description="E.g. {'tops': 'M', 'bottoms': '32', 'shoes': '10'}")

