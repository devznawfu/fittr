from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

class ItemUpdateSchema(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    category: Optional[str] = Field(None, description="upperwear, lowerwear, footwear, outerwear, accessories")
    subcategory: Optional[str] = Field(None, max_length=50)
    color: Optional[str] = Field(None, max_length=50)
    secondary_color: Optional[str] = Field(None, max_length=50)
    style_tags: Optional[List[str]] = None
    season: Optional[str] = Field(None, max_length=50)
    weather_suitability: Optional[Dict[str, Any]] = None
    needs_review: Optional[bool] = None

class ItemFilterSchema(BaseModel):
    category: Optional[str] = None
    color: Optional[str] = None
    needs_review: Optional[bool] = None

