"""
Outfit recommendation engine (CLAUDE.md section 8): a rule-based re-ranker on
top of pgvector similarity.

  1. weather filter       -> filter_by_weather()
  2. candidate search     -> app.services.candidates.top_k_for_slot()
  3. score combinations   -> score_combination()
  4. best + breakdown     -> OutfitRecommendationEngine.generate_outfit()

The weights and thresholds are hand-set; see
openspec/changes/recommender-to-spec/design.md, "Basis and limits".
"""
import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from itertools import combinations
from typing import Any, Dict, FrozenSet, List, Optional, Sequence, Tuple

from app.models.base import db
from app.models.item import Item
from app.models.outfit import Outfit, OutfitFeedback, OutfitItem, slot_for_category
from app.models.user import User
from app.services.candidates import resolve_preference_vector, top_k_for_slot
from app.services.vectors import cosine, embedding_space

# Color Theory definitions
NEUTRAL_COLORS = {"black", "white", "gray", "grey", "beige", "cream", "navy", "brown", "tan", "denim", "khaki", "charcoal"}
# No hue at all: these can sit in a tonal family or balance an outfit, but never
# in a hue relation (a black/white pair is not "complementary"). Known problem #18.
ACHROMATIC_COLORS = {"black", "white", "gray", "grey", "charcoal"}
ACCENT_COLORS = {"terracotta", "clay", "sage", "olive", "rust", "burgundy", "mustard", "emerald", "forest green", "coral"}

COMPLEMENTARY_PAIRS = {
    ("terracotta", "sage"), ("sage", "terracotta"),
    ("terracotta", "olive"), ("olive", "terracotta"),
    ("navy", "tan"), ("tan", "navy"),
    ("navy", "beige"), ("beige", "navy"),
    ("blue", "brown"), ("brown", "blue"),
    ("black", "white"), ("white", "black"),
    ("gray", "black"), ("black", "gray"),
    ("olive", "cream"), ("cream", "olive"),
    ("forest green", "beige"), ("beige", "forest green"),
}

SPLIT_COMPLEMENTARY_GROUPS = [
    {"olive", "rust", "navy"},
    {"terracotta", "sage", "navy"},
    {"olive", "terracotta", "mustard"},
    {"olive", "rust"},
    {"terracotta", "sage"},
    {"navy", "tan", "burgundy"},
    {"blue", "rust", "olive"},
]

TRIADIC_GROUPS = [
    {"navy", "terracotta", "olive"},
    {"blue", "rust", "sage"},
    {"black", "terracotta", "sage"},
]

TONAL_FAMILIES = [
    {"brown", "tan", "beige", "cream", "khaki"},
    {"black", "gray", "grey", "white", "charcoal"},
    {"navy", "blue", "denim", "indigo"},
    {"olive", "sage", "emerald", "forest green"},
    {"terracotta", "rust", "clay", "coral", "burgundy"},
]

def compute_feedback_decay(delta_days: float, half_life_days: float = 30.0) -> float:
    """Computes exponential time-decay weight W = exp(-lambda * delta_days)."""
    if delta_days <= 0:
        return 1.0
    decay_lambda = math.log(2) / max(1.0, half_life_days)
    return math.exp(-decay_lambda * delta_days)

def cosine_similarity(v1: Optional[List[float]], v2: Optional[List[float]]) -> float:
    """Computes cosine similarity between two 512-dim embedding vectors."""
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.5  # Neutral default
    dot = sum(a * b for a, b in zip(v1, v2))
    norm_a = math.sqrt(sum(a * a for a in v1))
    norm_b = math.sqrt(sum(b * b for b in v2))
    if norm_a == 0 or norm_b == 0:
        return 0.5
    return max(0.0, min(1.0, (dot / (norm_a * norm_b) + 1.0) / 2.0))


W_COLOR, W_WEATHER, W_PREFERENCE = 0.40, 0.30, 0.30
OUTERWEAR_REQUIRED_BELOW_C = 14.0
OUTERWEAR_EXCLUDED_ABOVE_C = 26.0
DEFAULT_SUITABILITY = {"min_temp": 10, "max_temp": 30, "rain_safe": True}
PAIR_PENALTY = 0.5
PAIR_HALF_LIFE_DAYS = 30.0
PAIR_PENALTY_CAP = 0.5
RECENT_WEIGHT = 0.30
RECENT_WINDOW_HOURS = 24.0
RECENT_HALF_LIFE_HOURS = 6.0
RECENT_LOOKBACK = 20
SLOTS = ("top", "bottom", "footwear", "outerwear", "accessory")


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def color_harmony_with_rule(colors: Sequence[str]) -> Tuple[float, str]:
    """Color harmony score (0.1 to 1.0) and the name of the rule that drove it."""
    if not colors:
        return 0.5, "none"
    clean = [c.lower().strip() for c in colors if c]
    if len(clean) <= 1:
        return 0.88, "single"
    color_set = set(clean)
    if len(color_set) == 1:
        return 0.92, "monochrome"
    for fam in TONAL_FAMILIES:
        if color_set.issubset(fam):
            return 0.90, "tonal"

    score, rule = 0.55, None
    for group in SPLIT_COMPLEMENTARY_GROUPS:
        if group.issubset(color_set) or (len(color_set) >= 2 and color_set.issubset(group)):
            score += 0.38
            rule = rule or "split-complementary"
            break
    for group in TRIADIC_GROUPS:
        if group.issubset(color_set):
            score += 0.35
            rule = rule or "triadic"
            break
    for i in range(len(clean)):
        for j in range(i + 1, len(clean)):
            if (clean[i], clean[j]) in COMPLEMENTARY_PAIRS:
                score += 0.35  # the score is unchanged; only the label is held back
                if not {clean[i], clean[j]} & ACHROMATIC_COLORS:
                    rule = rule or "complementary"

    non_neutrals = [c for c in clean if c not in NEUTRAL_COLORS]
    if len(non_neutrals) <= 1:
        score += 0.30
        rule = rule or "neutral-balance"
    elif len(non_neutrals) == 2:
        pair = (non_neutrals[0], non_neutrals[1])
        if pair in COMPLEMENTARY_PAIRS or any(set(pair).issubset(g) for g in SPLIT_COMPLEMENTARY_GROUPS):
            score += 0.22
        else:
            score -= 0.15
    else:
        score -= 0.35
    return max(0.1, min(1.0, score)), rule or "clash"


def suitability(item: Item) -> Tuple[float, float, bool]:
    raw = item.weather_suitability or {}
    lo = raw.get("min_temp")
    hi = raw.get("max_temp")
    rain_safe = raw.get("rain_safe")
    lo = float(DEFAULT_SUITABILITY["min_temp"] if lo is None else lo)
    hi = float(DEFAULT_SUITABILITY["max_temp"] if hi is None else hi)
    if lo > hi:
        lo, hi = hi, lo
    return lo, hi, bool(DEFAULT_SUITABILITY["rain_safe"] if rain_safe is None else rain_safe)


def passes_weather(item: Item, temp_c: float, is_raining: bool) -> bool:
    lo, hi, rain_safe = suitability(item)
    return lo <= temp_c <= hi and (rain_safe or not is_raining)


def weather_fit(item: Item, temp_c: float, is_raining: bool) -> float:
    """1.0 when today sits mid-range for the garment, 0.7 at the edge, then
    falling 0.08 per degree outside (relaxed slots only); -0.35 in rain if not
    rain-safe."""
    lo, hi, rain_safe = suitability(item)
    if lo <= temp_c <= hi:
        half = (hi - lo) / 2.0
        fit = 1.0 if half == 0 else 1.0 - 0.3 * abs(temp_c - (lo + hi) / 2.0) / half
    else:
        outside = lo - temp_c if temp_c < lo else temp_c - hi
        fit = 0.7 - 0.08 * outside
    if is_raining and not rain_safe:
        fit -= 0.35
    return max(0.0, min(1.0, fit))


def is_socks(item: Item) -> bool:
    return (item.subcategory or "").strip().lower() == "socks" or item.capture_type == "socks"


def shoes_over_socks(footwear: List[Item]) -> List[Item]:
    """Socks are filed under footwear (CLAUDE.md 10.1) but never replace shoes:
    with any shoes owned, only shoes are candidates for the footwear slot.
    Socks are picked only when the user owns no shoes at all."""
    shoes = [it for it in footwear if not is_socks(it)]
    return shoes or footwear


def filter_by_weather(by_slot: Dict[str, List[Item]], temp_c: float,
                      is_raining: bool) -> Tuple[Dict[str, List[Item]], List[str], str]:
    """Step 1. Returns (items per slot that suit today, relaxed slots, outerwear mode)."""
    if by_slot["outerwear"] and temp_c < OUTERWEAR_REQUIRED_BELOW_C:
        outer_mode = "required"
    elif temp_c > OUTERWEAR_EXCLUDED_ABOVE_C:
        outer_mode = "excluded"
    else:
        outer_mode = "optional"

    required = {"top", "bottom"}
    if by_slot["footwear"]:
        required.add("footwear")
    if outer_mode == "required":
        required.add("outerwear")

    passed: Dict[str, List[Item]] = {}
    relaxed: List[str] = []
    for slot in SLOTS:
        items = by_slot[slot]
        if slot == "outerwear" and outer_mode == "excluded":
            passed[slot] = []
            continue
        ok = [it for it in items if passes_weather(it, temp_c, is_raining)]
        if not ok and items and slot in required:
            # Nothing the user owns suits today: use what they have, and say so.
            ok = list(items)
            relaxed.append(slot)
        passed[slot] = ok
    return passed, relaxed, outer_mode


def rejected_pair_weights(user_id: str, now: datetime) -> Dict[FrozenSet[str], float]:
    """Pairs of garments that appeared together in a rejected outfit, each
    weighted 0.5 and halving every 30 days."""
    rows = (
        db.session.query(OutfitFeedback.outfit_id, OutfitFeedback.created_at, OutfitItem.item_id)
        .join(OutfitItem, OutfitItem.outfit_id == OutfitFeedback.outfit_id)
        .filter(OutfitFeedback.user_id == user_id, OutfitFeedback.action == "reject")
        .all()
    )
    by_outfit: Dict[str, Tuple[Optional[datetime], List[str]]] = {}
    for outfit_id, created_at, item_id in rows:
        by_outfit.setdefault(outfit_id, (created_at, []))[1].append(item_id)

    weights: Dict[FrozenSet[str], float] = {}
    for created_at, item_ids in by_outfit.values():
        age_days = max(0.0, (now - (_as_utc(created_at) or now)).total_seconds() / 86400.0)
        weight = PAIR_PENALTY * compute_feedback_decay(age_days, PAIR_HALF_LIFE_DAYS)
        for a, b in combinations(sorted(set(item_ids)), 2):
            key = frozenset((a, b))
            weights[key] = weights.get(key, 0.0) + weight
    return weights


def recent_outfits(user_id: str, now: datetime) -> List[Tuple[FrozenSet[str], float]]:
    """(piece ids, age in hours) of this user's outfits from the last 24 h."""
    outfits = (Outfit.query.filter_by(user_id=user_id)
               .order_by(Outfit.created_at.desc()).limit(RECENT_LOOKBACK).all())
    recent = []
    for outfit in outfits:
        created = _as_utc(outfit.created_at)
        if created is None:
            continue
        age_hours = max(0.0, (now - created).total_seconds() / 3600.0)
        if age_hours <= RECENT_WINDOW_HOURS and outfit.item_ids:
            recent.append((frozenset(outfit.item_ids), age_hours))
    return recent


@dataclass
class ScoringContext:
    temp_c: float
    is_raining: bool
    preference: Optional[List[float]]
    pair_weights: Dict[FrozenSet[str], float]
    recent: List[Tuple[FrozenSet[str], float]]
    space: Optional[str] = None  # the preference vector's space; other spaces score neutral
    _fit: Dict[str, float] = field(default_factory=dict)
    _sim: Dict[str, float] = field(default_factory=dict)

    def fit(self, item: Item) -> float:
        if item.id not in self._fit:
            self._fit[item.id] = weather_fit(item, self.temp_c, self.is_raining)
        return self._fit[item.id]

    def similarity(self, item: Item) -> float:
        if item.id not in self._sim:
            comparable = self.space is None or embedding_space(item.cv_backend) == self.space
            sim = cosine(item.embedding, self.preference) if self.preference and comparable else None
            self._sim[item.id] = 0.5 if sim is None else (sim + 1.0) / 2.0
        return self._sim[item.id]


def score_combination(pieces: Sequence[Item], ctx: ScoringContext) -> Dict[str, Any]:
    """Step 3: the section 8 score and its breakdown for one combination."""
    harmony, rule = color_harmony_with_rule([p.color for p in pieces if p.color])
    fit = sum(ctx.fit(p) for p in pieces) / len(pieces)
    sim = sum(ctx.similarity(p) for p in pieces) / len(pieces)
    pair = min(PAIR_PENALTY_CAP, sum(
        ctx.pair_weights.get(frozenset((a.id, b.id)), 0.0) for a, b in combinations(pieces, 2)
    ))
    ids = frozenset(p.id for p in pieces)
    recent = max(
        (RECENT_WEIGHT * len(ids & shown) / len(ids | shown)
         * compute_feedback_decay(age_hours, RECENT_HALF_LIFE_HOURS)
         for shown, age_hours in ctx.recent),
        default=0.0,
    )
    score = W_COLOR * harmony + W_WEATHER * fit + W_PREFERENCE * sim - pair - recent
    return {
        "score": score, "color_harmony": harmony, "color_rule": rule, "weather_fit": fit,
        "preference_similarity": sim, "rejected_pair_penalty": pair, "recent_penalty": recent,
    }


def _best(options: Sequence[List[Item]], ctx: ScoringContext) -> Tuple[List[Item], Dict[str, Any]]:
    best = None
    for pieces in options:
        result = score_combination(pieces, ctx)
        if best is None or result["score"] > best[1]["score"]:
            best = (pieces, result)
    return best


class OutfitRecommendationEngine:
    """Section 8 engine. The static color/weather helpers are also used by the
    capsule planner."""

    @staticmethod
    def calculate_color_harmony(colors: List[str]) -> float:
        """Color harmony score only (used by the capsule planner)."""
        return color_harmony_with_rule(colors)[0]

    @staticmethod
    def calculate_weather_compatibility(item: Item, temp_c: float, is_raining: bool) -> float:
        """Calculates how well an individual garment fits the weather conditions with layering hierarchy."""
        suitability = item.weather_suitability or {}
        min_temp = suitability.get("min_temp", 10)
        max_temp = suitability.get("max_temp", 30)
        rain_safe = suitability.get("rain_safe", True)

        score = 1.0
        # Temperature penalty if outside comfort window
        if temp_c < min_temp:
            penalty = (min_temp - temp_c) * 0.08
            score -= penalty
        elif temp_c > max_temp:
            penalty = (temp_c - max_temp) * 0.08
            score -= penalty

        # Rain penalty
        if is_raining and not rain_safe:
            score -= 0.35

        # Multi-tier weather layering hierarchy logic
        if temp_c < 14:
            if item.category == "outerwear":
                score += 0.4
            elif item.category == "upperwear" and suitability.get("max_temp", 30) > 28:
                score -= 0.25
        elif temp_c > 26:
            if item.category == "outerwear":
                score -= 0.6
            elif item.category in ("upperwear", "lowerwear"):
                score += 0.25

        return max(0.05, min(1.0, score))

    @staticmethod
    def _extend(base: List[Item], cands: Dict[str, List[Item]], outer_mode: str,
                ctx: ScoringContext, locked: Optional[Dict[str, Optional[Item]]] = None
                ) -> Tuple[List[Item], Dict[str, Any]]:
        """Attach outerwear (when required, or when it raises the score) and an
        accessory (only when it raises the score). A locked accessory is always
        worn."""
        if outer_mode == "required" and cands["outerwear"]:
            options = [base + [o] for o in cands["outerwear"]]
        elif outer_mode == "optional":
            options = [base] + [base + [o] for o in cands["outerwear"]]
        else:
            options = [base]
        with_outer, _ = _best(options, ctx)
        accessories = [with_outer + [a] for a in cands["accessory"]]
        if (locked or {}).get("accessory") is not None:
            return _best(accessories, ctx)
        return _best([with_outer] + accessories, ctx)

    @staticmethod
    def _context(user_id: str, items: List[Item], weather: Dict[str, Any], now: datetime,
                 chosen_by_user: bool = False
                 ) -> Tuple[ScoringContext, Optional[List[float]], bool, Optional[str]]:
        """The scoring context. A look the user chose piece by piece skips the
        recent penalty: that rule only keeps Spin from repeating itself, and
        a look you built is not a repeat (it would otherwise lose points for
        sharing pieces with the cover you built it from)."""
        temp_c = float(weather["temperature"])
        is_raining = bool(weather.get("is_raining", False))
        preference, cold_start, space = resolve_preference_vector(user_id, items)
        recent = [] if chosen_by_user else recent_outfits(user_id, now)
        ctx = ScoringContext(temp_c, is_raining, preference,
                             rejected_pair_weights(user_id, now), recent, space=space)
        return ctx, preference, cold_start, space

    @staticmethod
    def rank_reels(pieces: List[Item], by_slot: Dict[str, List[Item]], ctx: ScoringContext
                   ) -> Dict[str, List[str]]:
        """The issue reels: for each slot in the chosen look, every piece the
        user owns for it, best first, ranked by the score the look gets with
        that piece swapped in (the rest unchanged). So the next piece on a
        reel is the next-best swap. Ties keep the closet's order."""
        line = {slot_for_category(p.category): p for p in pieces}
        reels: Dict[str, List[str]] = {}
        for slot, chosen in line.items():
            pool = by_slot.get(slot) or []
            if chosen.id not in {it.id for it in pool}:
                pool = [chosen] + list(pool)
            scored = []
            for order, item in enumerate(pool):
                swapped = [item if p is chosen else p for p in pieces]
                scored.append((-score_combination(swapped, ctx)["score"], order, item.id))
            reels[slot] = [item_id for _, _, item_id in sorted(scored)]
        return reels

    @classmethod
    def score_line(cls, user_id: str, weather: Dict[str, Any], pieces: List[Item],
                   now: Optional[datetime] = None) -> Dict[str, Any]:
        """The section 8 score of a look the user built themselves (read only)."""
        now = now or datetime.now(timezone.utc)
        items = Item.query.filter_by(user_id=user_id).all()
        ctx, _, cold_start, _ = cls._context(user_id, items, weather, now, chosen_by_user=True)
        result = score_combination(pieces, ctx)
        metrics = {k: round(v, 3) if isinstance(v, float) else v for k, v in result.items()}
        metrics["cold_start"] = cold_start
        return metrics

    @classmethod
    def generate_outfit(cls, user_id: str, weather: Dict[str, Any], occasion: str = "casual",
                        now: Optional[datetime] = None,
                        locked: Optional[Dict[str, Optional[Item]]] = None) -> Optional[Dict[str, Any]]:
        """Section 8: weather filter -> candidates -> score -> best. None when the
        user owns no top or no bottom.

        `locked` (the issue reels): slot -> the user's own piece, kept as is and
        outside the weather filter (the user's choice wins; it still scores
        its weather fit); slot -> None keeps that optional slot empty. The
        engine picks the other slots around the locked pieces."""
        locked = locked or {}
        now = now or datetime.now(timezone.utc)
        items = Item.query.filter_by(user_id=user_id).order_by(Item.created_at.asc()).all()
        by_slot: Dict[str, List[Item]] = {slot: [] for slot in SLOTS}
        for item in items:
            by_slot[slot_for_category(item.category)].append(item)
        if not by_slot["top"] or not by_slot["bottom"]:
            return None
        # Before the weather filter, so a relaxed footwear slot falls back to
        # shoes, never to socks.
        by_slot["footwear"] = shoes_over_socks(by_slot["footwear"])

        temp_c = float(weather["temperature"])
        is_raining = bool(weather.get("is_raining", False))
        passed, relaxed, outer_mode = filter_by_weather(by_slot, temp_c, is_raining)

        user = db.session.get(User, user_id)
        style = user.style_preference if user else None
        # Every slot locked = the user's own look, saved as is (no engine choice).
        exact = {"top", "bottom", "footwear", "outerwear", "accessory"} <= set(locked)
        ctx, preference, cold_start, space = cls._context(user_id, items, weather, now, chosen_by_user=exact)
        cands = {slot: top_k_for_slot(user_id, passed[slot], preference, style, space=space) for slot in SLOTS}

        # Locked slots: exactly the user's piece (or nothing), whatever the filter said.
        for slot, item in locked.items():
            cands[slot] = [item] if item is not None else []
            if slot in relaxed:
                relaxed.remove(slot)
        if "outerwear" in locked:
            outer_mode = "required" if locked["outerwear"] is not None else "excluded"

        best = None
        scored = 0
        for top in cands["top"]:
            for bottom in cands["bottom"]:
                for shoes in (cands["footwear"] or [None]):
                    base = [top, bottom] + ([shoes] if shoes else [])
                    scored += 1
                    pieces, result = cls._extend(base, cands, outer_mode, ctx, locked)
                    if best is None or result["score"] > best[1]["score"]:
                        best = (pieces, result)

        pieces, result = best
        metrics = {k: round(v, 3) if isinstance(v, float) else v for k, v in result.items()}
        metrics.update({
            "cold_start": cold_start,
            "relaxed_slots": relaxed,
            "combinations_scored": scored,
            "candidates_per_slot": {slot: len(c) for slot, c in cands.items()},
            "locked_slots": sorted(slot for slot, item in locked.items() if item is not None),
        })
        color = (pieces[0].color or "daily").capitalize()
        return {
            "name": f"{occasion.capitalize()} {color} Look",
            "pieces": [(item, slot_for_category(item.category)) for item in pieces],
            "score": metrics["score"],
            "metrics": metrics,
            "occasion": occasion,
            "reels": cls.rank_reels(pieces, by_slot, ctx),
        }


ai_engine = OutfitRecommendationEngine()
