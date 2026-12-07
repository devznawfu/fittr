"""Guided capture (CLAUDE.md section 10): the capture types and the check-6 rule.

Check 6 ("right type") is pretrained OpenFashionCLIP zero-shot, not a model we
trained: the frame is compared with one text prompt per capture type and the
best match wins. The rest of guided capture (outline, light, background) is our
own product rules, in the browser."""
from dataclasses import dataclass
from typing import Dict, Sequence, Tuple

import numpy as np

MATCH_THRESHOLD = 0.55


@dataclass(frozen=True)
class CaptureType:
    key: str
    label: str
    category: str
    subcategory: str          # section 10.1 default (used by the stand-in)
    family: Tuple[str, ...]   # subcategories the real model may refine to
    prompt: str               # section 10.1 zero-shot prompt for check 6


_TYPES: Sequence[CaptureType] = (
    CaptureType("top", "Top", "upperwear", "top",
                ("t-shirt", "shirt", "polo shirt", "tank top", "sweater", "hoodie", "sweatshirt"),
                "a photo of a shirt laid flat"),
    CaptureType("jacket", "Jacket", "outerwear", "jacket",
                ("jacket", "coat", "denim jacket", "blazer", "raincoat"),
                "a photo of a jacket laid flat"),
    CaptureType("pants", "Pants", "lowerwear", "pants", ("jeans", "pants"),
                "a photo of a pair of pants laid flat"),
    CaptureType("shorts", "Shorts", "lowerwear", "shorts", ("shorts",),
                "a photo of a pair of shorts laid flat"),
    CaptureType("skirt", "Skirt", "lowerwear", "skirt", ("skirt",),
                "a photo of a skirt laid flat"),
    CaptureType("shoes", "Shoes", "footwear", "shoes", ("sneakers", "boots", "sandals", "dress shoes"),
                "a side view photo of a shoe"),
    CaptureType("socks", "Socks", "footwear", "socks", ("socks",),
                "a photo of a pair of socks"),
    CaptureType("cap", "Cap", "accessories", "cap", ("cap",),
                "a photo of a baseball cap"),
)

CAPTURE_TYPES: Dict[str, CaptureType] = {t.key: t for t in _TYPES}
CAPTURE_PROMPTS: Tuple[str, ...] = tuple(t.prompt for t in _TYPES)

# The six section 10.2 checks, as sent in an upload's capture_checks.
CHECK_KEYS: Tuple[str, ...] = ("light", "steady", "background", "in_frame", "fills", "type")


def decide_match(probabilities: Sequence[float], selected: str) -> dict:
    """probabilities: one per CAPTURE_TYPES entry, in order. Match = the selected
    type is the top-1 label AND its probability >= 0.55."""
    probs = np.asarray(probabilities, dtype=np.float64)
    keys = list(CAPTURE_TYPES)
    top_label = keys[int(probs.argmax())]
    confidence = round(float(probs[keys.index(selected)]), 4)
    return {
        "type": selected,
        "match": top_label == selected and confidence >= MATCH_THRESHOLD,
        "confidence": confidence,
        "top_label": top_label,
    }
