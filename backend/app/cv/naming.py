"""Automatic garment names (Phase 6).

A garment uploaded without a name starts with a placeholder ("New Garment" or
the capture type's label) and is named from its tags once the CV pipeline has
run: "Navy jeans". A name the user typed is never replaced. There is no
"name is automatic" column: a name counts as automatic when it is a
placeholder or equals what auto_name() gives for the item's current tags
(with or without the color).

The color only goes into the name once the tags are trusted: while an item
is flagged needs_review its color is a guess, and a wrong guess printed in
the name ("Sage shorts" for blue denim) is worse than no color ("Shorts").
Confirming or correcting the tags puts the color in."""
from typing import Optional

from app.cv.capture import CAPTURE_TYPES

# Plain word for a category when there is no subcategory.
_CATEGORY_WORD = {
    "upperwear": "top",
    "lowerwear": "bottoms",
    "footwear": "shoes",
    "outerwear": "jacket",
    "accessories": "accessory",
}

_PLACEHOLDERS = {"", "new garment", "untitled garment"} | {t.label.lower() for t in CAPTURE_TYPES.values()}


def is_placeholder_name(name: Optional[str]) -> bool:
    return (name or "").strip().lower() in _PLACEHOLDERS


def auto_name(color: Optional[str], subcategory: Optional[str], category: Optional[str]) -> str:
    """"Navy jeans", "White t-shirt", or "Shoes" when nothing else is known."""
    color = (color or "").strip().lower()
    if color == "auto":
        color = ""
    kind = (subcategory or "").strip().lower() or _CATEGORY_WORD.get((category or "").lower(), "piece")
    text = f"{color} {kind}".strip()
    return text[:1].upper() + text[1:]


def trusted_name(color, subcategory, category, needs_review: bool) -> str:
    """The automatic name, with the color only when the tags are trusted."""
    return auto_name(None if needs_review else color, subcategory, category)


def is_automatic_name(name: Optional[str], color, subcategory, category) -> bool:
    text = (name or "").strip()
    return (is_placeholder_name(text)
            or text == auto_name(color, subcategory, category)
            or text == auto_name(None, subcategory, category))
