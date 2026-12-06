"""CLAUDE.md section 7.3: category + subcategory -> weather_suitability.

A lookup table (a value transformation), not something a model learned. The
ranges are our own hand-set product rules, chosen to agree with the engine's
outerwear thresholds (required below 14 C, left out above 26 C)."""
from typing import Dict, Optional, Tuple

Range = Tuple[int, int, bool]  # (min_temp C, max_temp C, rain_safe)

CATEGORY_DEFAULTS: Dict[str, Range] = {
    "upperwear": (10, 35, True),
    "lowerwear": (0, 32, True),
    "footwear": (0, 35, True),
    "outerwear": (0, 18, True),
    "accessories": (-10, 40, True),
}

SUBCATEGORY_RANGES: Dict[Tuple[str, str], Range] = {
    ("upperwear", "t-shirt"): (18, 40, True),
    ("upperwear", "shirt"): (12, 34, True),
    ("upperwear", "polo shirt"): (18, 38, True),
    ("upperwear", "tank top"): (24, 45, True),
    ("upperwear", "sweater"): (-5, 18, True),
    ("upperwear", "hoodie"): (0, 20, True),
    ("upperwear", "sweatshirt"): (0, 20, True),
    ("lowerwear", "jeans"): (0, 28, True),
    ("lowerwear", "pants"): (-5, 30, True),
    ("lowerwear", "shorts"): (22, 45, True),
    ("lowerwear", "skirt"): (16, 38, True),
    ("footwear", "sneakers"): (5, 35, True),
    ("footwear", "boots"): (-15, 22, True),
    ("footwear", "sandals"): (22, 45, False),
    ("footwear", "dress shoes"): (5, 32, False),
    ("footwear", "socks"): (-10, 40, True),
    ("outerwear", "jacket"): (0, 18, True),
    ("outerwear", "coat"): (-20, 12, True),
    ("outerwear", "denim jacket"): (10, 22, False),
    ("outerwear", "blazer"): (10, 24, False),
    ("outerwear", "raincoat"): (5, 22, True),
    ("accessories", "cap"): (10, 40, True),
    ("accessories", "beanie"): (-15, 12, True),
    ("accessories", "scarf"): (-15, 12, True),
    ("accessories", "bag"): (-20, 45, True),
    ("accessories", "belt"): (-20, 45, True),
}

UNKNOWN_CATEGORY: Range = (0, 35, True)


def weather_suitability_for(category: Optional[str], subcategory: Optional[str]) -> dict:
    cat = (category or "").strip().lower()
    sub = (subcategory or "").strip().lower()
    low, high, rain_safe = SUBCATEGORY_RANGES.get(
        (cat, sub), CATEGORY_DEFAULTS.get(cat, UNKNOWN_CATEGORY)
    )
    return {"min_temp": low, "max_temp": high, "rain_safe": rain_safe}
