"""The heuristic stand-in (NOT SAM2, NOT OpenFashionCLIP).

Kept for demo safety: CV_BACKEND=auto falls back to it when the real models
can't load, and the test suite uses it. Every item it tags gets
needs_review = true and cv_backend = "heuristic", so it never passes itself off
as the real models (CLAUDE.md section 3.4)."""
import io
import math
from typing import List, Optional, Tuple

from PIL import Image

from app.cv.classify import Classification

HINT_SUBCATEGORY = {
    "upperwear": "top",
    "lowerwear": "pants",
    "footwear": "shoes",
    "outerwear": "jacket",
    "accessories": "accessory",
}


def classify_by_shape(w: int, h: int, color_name: str, hint: Optional[str] = None) -> Classification:
    """Category from the cut-out's aspect ratio. With a category hint the hint
    wins and the subcategory is generic, so it can't contradict the category."""
    if hint in HINT_SUBCATEGORY:
        return Classification(hint, HINT_SUBCATEGORY[hint], 0.0, [])
    aspect = h / float(max(1, w))
    if aspect > 1.35:
        sub = "pants" if color_name in ("black", "navy", "gray", "beige") else "jeans"
        return Classification("lowerwear", sub, 0.0, ["casual"])
    if aspect < 0.65:
        return Classification("accessories", "bag", 0.0, ["minimalist"])
    if aspect < 0.85:
        return Classification("footwear", "sneakers" if color_name in ("white", "black") else "shoes", 0.0, ["casual"])
    if color_name in ("navy", "olive", "black") and aspect > 1.05:
        return Classification("outerwear", "jacket", 0.0, ["casual"])
    return Classification("upperwear", "t-shirt" if color_name in ("white", "gray", "black") else "shirt",
                          0.0, ["casual"])


def pseudo_embedding(image_bytes: bytes, category: str, dominant_rgb: Tuple[int, int, int]) -> List[float]:
    """A deterministic 512-d vector from color, category and a 32x32 thumbnail.
    Only comparable with other stand-in vectors, never with OpenFashionCLIP."""
    dim = 512
    vec = [0.0] * dim
    r, g, b = (c / 255.0 for c in dominant_rgb)
    for i in range(64):
        phase = i * 0.1
        vec[i] = r * math.sin(phase) + g * math.cos(phase) + b * math.sin(phase * 1.5)
    offset = {"upperwear": 1.2, "lowerwear": 2.4, "footwear": 3.6, "outerwear": 4.8, "accessories": 6.0}.get(category, 1.0)
    for i in range(64, 192):
        vec[i] = math.sin((i - 64) * 0.2 + offset) * 0.8
    with Image.open(io.BytesIO(image_bytes)) as img:
        thumb = list(img.convert("L").resize((32, 32)).tobytes())  # one byte per pixel (getdata is deprecated)
    for idx, i in enumerate(range(192, dim)):
        vec[i] = (thumb[idx % len(thumb)] / 255.0 - 0.5) * 1.2
    norm = math.sqrt(sum(x * x for x in vec))
    return [round(x / norm, 6) for x in vec] if norm else vec
