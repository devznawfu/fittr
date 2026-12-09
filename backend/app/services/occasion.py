"""How well a garment suits an occasion, for the trip planner (capsules only).

Rule-based like the rest of the engine (CLAUDE.md section 3 item 3): a piece
starts neutral (0.5), gains for a subcategory that suits the occasion and for
matching style tags, and loses for one that clashes with it. The outfit engine
(section 8) does not use this; occasion there is only a label.
"""
from typing import Iterable, List, Optional, Sequence

OCCASIONS = ("casual", "travel", "work", "formal")
# What the screens call them ("travel" is the Transit day).
OCCASION_LABEL = {"casual": "casual", "travel": "transit", "work": "work", "formal": "formal"}

# Subcategories are the CV labels (app/cv/classify.py); styles the onboarding ones.
_RULES = {
    "casual": {
        "styles": {"casual", "streetwear", "minimalist", "vintage"},
        "good": {"t-shirt", "polo shirt", "hoodie", "sweatshirt", "jeans", "shorts", "sneakers", "sandals",
                 "denim jacket", "jacket", "cap"},
        "avoid": {"blazer", "dress shoes"},
    },
    # A day on a bus, train or plane: soft layers and shoes you can walk in.
    "travel": {
        "styles": {"casual", "streetwear", "minimalist"},
        "good": {"t-shirt", "hoodie", "sweatshirt", "sweater", "jeans", "pants", "sneakers", "jacket",
                 "denim jacket"},
        "avoid": {"dress shoes", "blazer", "sandals"},
    },
    "work": {
        "styles": {"smart-casual", "classic", "minimalist"},
        "good": {"shirt", "polo shirt", "sweater", "pants", "skirt", "blazer", "coat", "dress shoes", "boots"},
        "avoid": {"tank top", "shorts", "hoodie", "sweatshirt", "sandals", "cap"},
    },
    "formal": {
        "styles": {"classic", "smart-casual"},
        "good": {"shirt", "pants", "skirt", "blazer", "coat", "dress shoes"},
        "avoid": {"tank top", "shorts", "hoodie", "sweatshirt", "t-shirt", "jeans", "sneakers", "sandals",
                  "denim jacket", "cap"},
    },
}

GOOD_BONUS = 0.3
AVOID_PENALTY = 0.4
STYLE_BONUS = 0.1  # per matching style tag, at most two


def normalize_occasion(value: Optional[str], default: str = "casual") -> str:
    v = (value or "").strip().lower()
    return v if v in OCCASIONS else default


def occasion_fit(item, occasion: str) -> float:
    """0..1: how well this piece suits the occasion (0.5 = neutral)."""
    rules = _RULES.get(occasion)
    if rules is None:
        return 0.5
    sub = (getattr(item, "subcategory", None) or "").lower()
    score = 0.5
    if sub in rules["good"]:
        score += GOOD_BONUS
    if sub in rules["avoid"]:
        score -= AVOID_PENALTY
    tags = {t.lower() for t in (getattr(item, "style_tags", None) or [])}
    score += STYLE_BONUS * min(2, len(tags & rules["styles"]))
    return max(0.0, min(1.0, score))


def mean_fit(item, day_occasions: Sequence[str]) -> float:
    if not day_occasions:
        return 0.5
    return sum(occasion_fit(item, o) for o in day_occasions) / len(day_occasions)


def coverage(items: Iterable, day_occasions: Sequence[str]) -> float:
    """Mean over the trip's days of the best fit any packed piece has for that day."""
    items = list(items)
    if not items or not day_occasions:
        return 0.5
    return sum(max(occasion_fit(it, o) for it in items) for o in day_occasions) / len(day_occasions)


def pick_for_occasions(candidates: List, k: int, day_occasions: Sequence[str], base: dict,
                       weight: float = 0.5) -> List:
    """Choose k pieces. When there is room for one per distinct occasion, first
    take the best piece for each occasion (if it actually suits it); fill the
    rest by `base` (item id -> score, about 0..1) plus `weight` x the mean fit
    over the trip's days."""
    if k <= 0 or not candidates:
        return []
    distinct = list(dict.fromkeys(day_occasions))
    chosen: List = []
    if len(distinct) > 1 and k >= len(distinct):
        for occ in distinct:
            best = max(candidates, key=lambda c: (occasion_fit(c, occ), base.get(c.id, 0.0)))
            if occasion_fit(best, occ) > 0.5 and best not in chosen:
                chosen.append(best)
    ranked = sorted(candidates, key=lambda c: base.get(c.id, 0.0) + weight * mean_fit(c, day_occasions),
                    reverse=True)
    for c in ranked:
        if len(chosen) >= k:
            break
        if c not in chosen:
            chosen.append(c)
    return chosen[:k]
