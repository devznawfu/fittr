"""Re-run today's color step on garments that are already tagged
(`flask --app run cv-recolor`).

Colors were first named by RGB distance; since 2026-12-07 they use CIELAB and
near-neutrals may only get a neutral name (CLAUDE.md 7.3). Garments tagged
before that keep their old guesses ("sage" for blue denim). This recomputes
the colors from each garment's saved cut-out (its opaque pixels are exactly
the masked garment pixels), so no models or re-uploads are needed.

Safety: a dry run unless asked to apply; by default only garments still
flagged needs_review (the user hasn't confirmed or corrected their tags, so
nothing they set is overwritten). The review flag itself is never changed,
and typed names are never touched."""
import io
from dataclasses import dataclass
from typing import Callable, List, Optional, Tuple

import numpy as np
from PIL import Image

from app.cv.color import dominant_colors, nearest_palette_name
from app.cv.naming import is_automatic_name, trusted_name

# The cut-out's edge is softened; only clearly opaque pixels are garment.
OPAQUE = 200


def colors_from_cutout(png_bytes: bytes) -> Tuple[str, str]:
    img = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
    rgba = np.asarray(img)
    pixels = rgba[..., :3][rgba[..., 3] >= OPAQUE]
    dominant, secondary = dominant_colors(pixels)
    return nearest_palette_name(dominant), nearest_palette_name(secondary)


@dataclass
class Change:
    item: object
    old: Tuple[Optional[str], Optional[str]]
    new: Tuple[str, str]
    name: Optional[str]  # new name, or None when it stays


def plan(items, read_bytes: Callable[[str], Optional[bytes]], log: Callable[[str], None]) -> List[Change]:
    """What would change, item by item (nothing is written)."""
    changes = []
    for item in items:
        png = read_bytes(item.processed_image_key) if item.processed_image_key else None
        if not png:
            log(f"  skip  {item.name}: no cut-out in storage")
            continue
        new = colors_from_cutout(png)
        old = (item.color, item.secondary_color)
        if new == old:
            continue
        name = None
        if is_automatic_name(item.name, item.color, item.subcategory, item.category):
            renamed = trusted_name(new[0], item.subcategory, item.category, item.needs_review)
            name = renamed if renamed != item.name else None
        changes.append(Change(item, old, new, name))
    return changes


def apply(changes: List[Change]) -> None:
    for change in changes:
        change.item.color, change.item.secondary_color = change.new
        if change.name:
            change.item.name = change.name
