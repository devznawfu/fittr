import math
import random
from typing import List, Dict, Any, Optional, Tuple
from sqlalchemy import select
from app.models.base import db
from app.models.item import Item
from app.models.outfit import Outfit

# Color Theory definitions
NEUTRAL_COLORS = {"black", "white", "gray", "grey", "beige", "cream", "navy", "brown", "tan", "denim", "khaki", "charcoal"}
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

class OutfitRecommendationEngine:
    """
    AI Outfit Generation Engine combining:
    1. Weather suitability (temperature, precipitation, wind)
    2. Color theory harmony (monochrome, complementary, neutral balancing)
    3. pgvector / OpenFashionCLIP embedding similarity
    4. User feedback history (reinforcement from accepted/worn vs rejected outfits)
    5. Occasion and style compatibility
    """

    @staticmethod
    def calculate_color_harmony(colors: List[str]) -> float:
        """Evaluates color harmony score (0.0 to 1.0) of a set of garment colors."""
        if not colors:
            return 0.5

        clean_colors = [c.lower().strip() for c in colors if c]
        if len(clean_colors) <= 1:
            return 0.88

        color_set = set(clean_colors)

        # 1. Monochromatic check
        if len(color_set) == 1:
            return 0.92

        # 2. Tonal family check (e.g. shades of earth tones or monochrome neutrals)
        for fam in TONAL_FAMILIES:
            if color_set.issubset(fam):
                return 0.90

        score = 0.55

        # 3. Check for Split-Complementary and Triadic harmony groups
        for group in SPLIT_COMPLEMENTARY_GROUPS:
            if group.issubset(color_set) or (len(color_set) >= 2 and color_set.issubset(group)):
                score += 0.38
                break

        for group in TRIADIC_GROUPS:
            if group.issubset(color_set):
                score += 0.35
                break

        # 4. Check for complementary pairs
        for i in range(len(clean_colors)):
            for j in range(i + 1, len(clean_colors)):
                pair = (clean_colors[i], clean_colors[j])
                if pair in COMPLEMENTARY_PAIRS:
                    score += 0.35

        # 5. Check neutral balancing (classic minimalist rule: at most 1 non-neutral accent with neutrals)
        non_neutrals = [c for c in clean_colors if c not in NEUTRAL_COLORS]
        if len(non_neutrals) <= 1:
            # 1 accent + neutrals (e.g. terracotta + black + white)
            score += 0.30
        elif len(non_neutrals) == 2:
            pair = (non_neutrals[0], non_neutrals[1])
            if pair in COMPLEMENTARY_PAIRS or any(set(pair).issubset(g) for g in SPLIT_COMPLEMENTARY_GROUPS):
                score += 0.22
            else:
                score -= 0.15
        else:
            score -= 0.35

        return max(0.1, min(1.0, score))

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

    @classmethod
    def generate_outfit(
        cls,
        user_id: str,
        weather: Optional[Dict[str, Any]] = None,
        occasion: str = "casual",
        preferred_category: Optional[str] = None,
        preferred_color: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """
        Generates the highest-scoring outfit combination from user's wardrobe.
        """
        # Fetch all user items
        user_items: List[Item] = Item.query.filter_by(user_id=user_id).all()
        if not user_items:
            return None

        # Group items by category
        by_category: Dict[str, List[Item]] = {
            "upperwear": [],
            "lowerwear": [],
            "footwear": [],
            "outerwear": [],
            "accessories": []
        }
        for item in user_items:
            cat = item.category.lower() if item.category else "upperwear"
            if cat in by_category:
                by_category[cat].append(item)
            else:
                by_category["upperwear"].append(item)

        # Minimum required: at least one upperwear and one lowerwear (or dress/suit)
        if not by_category["upperwear"] or not by_category["lowerwear"]:
            # If user has few clothes, construct from whatever is available
            available = [it for it in user_items]
            if len(available) < 2:
                return {
                    "item_ids": [it.id for it in available],
                    "name": f"Minimal {occasion.capitalize()} Outfit",
                    "reasoning": "Selected all available closet items."
                }

        # Parse weather parameters
        temp_c = 21.0
        is_raining = False
        if weather:
            temp_c = float(weather.get("temperature", 21.0))
            rain_prob = float(weather.get("rain_probability", 0.0))
            condition = str(weather.get("condition", "")).lower()
            is_raining = rain_prob > 0.4 or "rain" in condition or "shower" in condition

        # User feedback weights with exponential time-decay
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
        past_outfits = Outfit.query.filter_by(user_id=user_id).all()
        item_feedback_boost = {}
        rejected_pair_penalties = {}

        for out in past_outfits:
            ids = out.item_ids or []
            out_date = out.updated_at or out.created_at or datetime.now(timezone.utc)
            if out_date.tzinfo is None:
                out_date = out_date.replace(tzinfo=timezone.utc)
            delta_days = max(0.0, (now - out_date).total_seconds() / 86400.0)
            decay = compute_feedback_decay(delta_days, half_life_days=30.0)

            if out.status in ("accepted", "worn") or out.is_favorite:
                for i_id in ids:
                    item_feedback_boost[i_id] = item_feedback_boost.get(i_id, 0.0) + (0.15 * decay)
            elif out.status == "rejected":
                for i in range(len(ids)):
                    for j in range(i + 1, len(ids)):
                        p1 = (ids[i], ids[j])
                        p2 = (ids[j], ids[i])
                        rejected_pair_penalties[p1] = rejected_pair_penalties.get(p1, 0.0) + (0.50 * decay)
                        rejected_pair_penalties[p2] = rejected_pair_penalties.get(p2, 0.0) + (0.50 * decay)

        # Multi-tier weather layering logic
        # Below 14°C: outerwear is strictly required if available in closet
        # Above 26°C: outerwear is excluded
        need_outerwear = (temp_c < 14 and len(by_category["outerwear"]) > 0) or (temp_c < 17 and len(by_category["outerwear"]) > 0)

        # Candidate selection
        best_score = -1.0
        best_combination: Optional[List[Item]] = None
        best_breakdown = {}

        # Limit search combinations to keep low latency
        upper_pool = by_category["upperwear"][:15]
        lower_pool = by_category["lowerwear"][:15]
        foot_pool = by_category["footwear"][:10] if by_category["footwear"] else [None]

        if temp_c > 26:
            outer_pool = [None]
        elif need_outerwear and by_category["outerwear"]:
            outer_pool = by_category["outerwear"][:6]
        else:
            outer_pool = [None] + by_category["outerwear"][:3]

        acc_pool = by_category["accessories"][:4] if by_category["accessories"] else [None]

        # Shuffle candidates slightly to provide fresh roulette variety on repeated rolls
        random.shuffle(upper_pool)
        random.shuffle(lower_pool)

        trials = 0
        max_trials = 60

        for top in upper_pool:
            for bottom in lower_pool:
                for shoes in foot_pool:
                    for jacket in outer_pool:
                        trials += 1
                        if trials > max_trials:
                            break

                        combo = [top, bottom]
                        if shoes:
                            combo.append(shoes)
                        if jacket:
                            combo.append(jacket)

                        # Check time-decayed rejection penalty
                        combo_ids = [it.id for it in combo]
                        rejection_penalty = sum(
                            rejected_pair_penalties.get((combo_ids[i], combo_ids[j]), 0.0)
                            for i in range(len(combo_ids))
                            for j in range(i + 1, len(combo_ids))
                        )
                        # Suppress combinations with strong recent rejection signal
                        if rejection_penalty > 0.45:
                            continue

                        # 1. Weather compatibility
                        weather_scores = [
                            cls.calculate_weather_compatibility(it, temp_c, is_raining)
                            for it in combo
                        ]
                        avg_weather = sum(weather_scores) / len(weather_scores)

                        # 2. Color harmony (split-complementary, triadic, tonal, neutral balancing)
                        combo_colors = [it.color for it in combo if it.color]
                        color_harmony = cls.calculate_color_harmony(combo_colors)

                        # 3. Vector Embedding Similarity (OpenFashionCLIP style consistency)
                        embeddings = [it.embedding for it in combo if it.embedding]
                        if len(embeddings) >= 2:
                            emb_sim = sum(
                                cosine_similarity(embeddings[i], embeddings[j])
                                for i in range(len(embeddings))
                                for j in range(i + 1, len(embeddings))
                            ) / (len(embeddings) * (len(embeddings) - 1) / 2)
                        else:
                            emb_sim = 0.7  # Default if embeddings are still processing

                        # 4. User feedback reinforcement with time-decay
                        feedback_boost = sum(
                            item_feedback_boost.get(it.id, 0.0) for it in combo
                        )

                        # 5. Preference match
                        pref_boost = 0.0
                        if preferred_color and any(it.color.lower() == preferred_color.lower() for it in combo if it.color):
                            pref_boost += 0.15

                        # 6. Occasion match
                        occasion_boost = 0.0
                        for it in combo:
                            tags = [t.lower() for t in (it.style_tags or [])]
                            if occasion.lower() in tags:
                                occasion_boost += 0.08

                        total_score = (
                            avg_weather * 0.30 +
                            color_harmony * 0.30 +
                            emb_sim * 0.20 +
                            min(feedback_boost, 0.20) -
                            min(rejection_penalty, 0.35) +
                            pref_boost +
                            occasion_boost
                        )

                        if total_score > best_score:
                            best_score = total_score
                            best_combination = combo
                            best_breakdown = {
                                "weather_score": round(avg_weather, 2),
                                "color_harmony": round(color_harmony, 2),
                                "style_cohesion": round(emb_sim, 2),
                                "total_score": round(total_score, 2),
                            }

        if not best_combination:
            # Fallback simple combination
            best_combination = [upper_pool[0], lower_pool[0]]
            if foot_pool and foot_pool[0]:
                best_combination.append(foot_pool[0])

        outfit_name = f"{occasion.capitalize()} {best_combination[0].color.capitalize()} Look"
        return {
            "name": outfit_name,
            "item_ids": [it.id for it in best_combination],
            "items": [it.to_dict() for it in best_combination],
            "metrics": best_breakdown,
            "occasion": occasion,
        }

ai_engine = OutfitRecommendationEngine()

