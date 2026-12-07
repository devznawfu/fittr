import itertools
from typing import List, Dict, Any, Optional, Tuple
from app.models.item import Item
from app.models.capsule import Capsule
from app.models.base import db
from app.services.ai_engine import ai_engine, cosine_similarity, shoes_over_socks

class CapsuleEngine:
    """
    Greedy bounded capsule wardrobe solver.
    Selects a minimal, interchangeable subset of garments for multi-day itineraries
    maximizing permutation potential and climate adaptability.
    """

    @staticmethod
    def _pair_harmony(top: Item, bottom: Item) -> float:
        colors = [top.primary_color, bottom.primary_color]
        c_score = ai_engine.calculate_color_harmony([c for c in colors if c])
        e_score = cosine_similarity(top.embedding, bottom.embedding)
        return 0.6 * c_score + 0.4 * e_score

    def generate_capsule(
        self,
        user_id: str,
        days: int = 3,
        occasion: str = "casual",
        forecast: Optional[List[Dict[str, Any]]] = None
    ) -> Optional[Dict[str, Any]]:
        days = max(2, min(14, int(days)))

        # 1. Normalize forecast
        itinerary_forecast = []
        forecast_by_day = {}
        if forecast:
            for f in forecast:
                d = f.get("day")
                if d is not None:
                    forecast_by_day[int(d)] = f

        for d in range(1, days + 1):
            if d in forecast_by_day:
                fc = dict(forecast_by_day[d])
                fc["day"] = d
                fc["temperature"] = float(fc.get("temperature", 20.0))
                fc["is_raining"] = bool(fc.get("is_raining", False))
                fc["condition"] = str(fc.get("condition", "Pleasant"))
            else:
                fc = {
                    "day": d,
                    "temperature": 20.0,
                    "is_raining": False,
                    "condition": "Pleasant"
                }
            itinerary_forecast.append(fc)

        min_temp = min(f["temperature"] for f in itinerary_forecast)
        max_temp = max(f["temperature"] for f in itinerary_forecast)
        rain_days = [f["day"] for f in itinerary_forecast if f.get("is_raining") or "rain" in f.get("condition", "").lower()]
        has_rain = len(rain_days) > 0
        needs_outerwear = (min_temp < 14.0) or has_rain

        # 2. Fetch user's active garments
        all_items = Item.query.filter_by(user_id=user_id).all()
        if not all_items:
            return None

        tops = [it for it in all_items if it.category == "upperwear"]
        bottoms = [it for it in all_items if it.category == "lowerwear"]
        # Socks never stand in for shoes (same rule as the outfit engine).
        shoes = shoes_over_socks([it for it in all_items if it.category == "footwear"])
        outers = [it for it in all_items if it.category == "outerwear"]
        accessories = [it for it in all_items if it.category == "accessories"]

        if not tops or not bottoms:
            return None

        # 3. Determine target counts
        if days == 2:
            target_bottoms = min(2, len(bottoms))
            target_tops = min(2, len(tops))
            target_shoes = min(1, len(shoes))
        elif days == 3:
            # Spec requirement: <= 3 upperwear, <= 2 lowerwear, 1 footwear
            target_bottoms = min(2, len(bottoms))
            target_tops = min(3, len(tops))
            target_shoes = min(1, len(shoes))
        elif days <= 5:
            target_bottoms = min(2, len(bottoms))
            target_tops = min(4, len(tops))
            target_shoes = min(2, len(shoes))
        elif days <= 8:
            target_bottoms = min(3, len(bottoms))
            target_tops = min(5, len(tops))
            target_shoes = min(2, len(shoes))
        else:
            target_bottoms = min(4, len(bottoms))
            target_tops = min(6, len(tops))
            target_shoes = min(2, len(shoes))

        # 4. Solve for optimal interchangeable set of bottoms and tops
        best_bottoms = []
        best_tops = []
        best_score = -1.0

        # Try all bottom combinations of size target_bottoms (capped to top candidates if large)
        bottom_combos = list(itertools.combinations(bottoms, target_bottoms)) if target_bottoms > 0 else [()]
        if not bottom_combos:
            bottom_combos = [tuple(bottoms)]

        for b_cand in bottom_combos:
            b_list = list(b_cand)
            # Evaluate tops against this bottom candidate set
            top_candidates = []
            for t in tops:
                # Check interchangeability constraint:
                # Top must form valid harmonic outfit with at least min(2, len(b_list)) bottoms
                harmonies = [self._pair_harmony(t, b) for b in b_list]
                valid_count = sum(1 for h in harmonies if h >= 0.55)
                req_valid = min(2, len(b_list))
                if valid_count >= req_valid or len(tops) <= target_tops:
                    avg_h = sum(harmonies) / max(1, len(harmonies))
                    top_candidates.append((t, avg_h))

            # If not enough tops satisfied the threshold, fallback to ranking all tops
            if len(top_candidates) < target_tops:
                ranked_all = []
                for t in tops:
                    harmonies = [self._pair_harmony(t, b) for b in b_list]
                    avg_h = sum(harmonies) / max(1, len(harmonies))
                    ranked_all.append((t, avg_h))
                ranked_all.sort(key=lambda x: x[1], reverse=True)
                top_candidates = ranked_all

            top_candidates.sort(key=lambda x: x[1], reverse=True)
            chosen_tops = [t for t, _ in top_candidates[:target_tops]]

            # Score this (bottoms, tops) selection
            if chosen_tops and b_list:
                total_h = sum(self._pair_harmony(t, b) for t in chosen_tops for b in b_list)
                avg_set_score = total_h / (len(chosen_tops) * len(b_list))
                if avg_set_score > best_score:
                    best_score = avg_set_score
                    best_bottoms = b_list
                    best_tops = chosen_tops

        # Fallback if somehow none selected
        if not best_tops:
            best_tops = tops[:target_tops]
        if not best_bottoms:
            best_bottoms = bottoms[:target_bottoms]

        # 5. Footwear selection
        selected_shoes = []
        if shoes and target_shoes > 0:
            # If rain is forecasted, prioritize rain-safe footwear
            if has_rain:
                rain_shoes = [s for s in shoes if (s.weather_suitability or {}).get("rain_safe", True)]
                if rain_shoes:
                    selected_shoes = rain_shoes[:target_shoes]
            if not selected_shoes:
                # Score versatility with selected tops & bottoms
                def shoe_score(s):
                    return sum(ai_engine.calculate_color_harmony([s.primary_color, it.primary_color])
                               for it in (best_tops + best_bottoms) if it.primary_color and s.primary_color)
                shoes_sorted = sorted(shoes, key=shoe_score, reverse=True)
                selected_shoes = shoes_sorted[:target_shoes]

        # 6. Outerwear selection
        selected_outers = []
        if outers:
            if has_rain or needs_outerwear:
                # Spec: include rain-safe outer layer or weather-resistant footwear
                rain_outers = [o for o in outers if (o.weather_suitability or {}).get("rain_safe", True)]
                target_outers = 1 if days <= 6 else min(2, len(outers))
                if rain_outers:
                    selected_outers = rain_outers[:target_outers]
                else:
                    selected_outers = outers[:target_outers]
            elif min_temp < 18.0:
                selected_outers = outers[:1]

        # Check rain requirement compliance:
        # If rain forecasted, verify that either selected outerwear is rain-safe or footwear is rain-safe
        if has_rain:
            has_rain_gear = (
                any((o.weather_suitability or {}).get("rain_safe", True) for o in selected_outers) or
                any((s.weather_suitability or {}).get("rain_safe", True) for s in selected_shoes)
            )
            if not has_rain_gear and outers:
                # Force include a rain-safe outer layer if available
                rain_outers = [o for o in outers if (o.weather_suitability or {}).get("rain_safe", True)]
                if rain_outers:
                    selected_outers = [rain_outers[0]]

        # 7. Generate Daily Schedule for the itinerary
        # Permutations of (top, bottom)
        all_pairs = list(itertools.product(best_tops, best_bottoms))
        distinct_combinations = []
        schedule = []
        used_pairs = []

        last_top_id = None
        last_bottom_id = None

        for day_fc in itinerary_forecast:
            day_num = day_fc["day"]
            temp_c = day_fc["temperature"]
            is_rain = bool(day_fc.get("is_raining")) or "rain" in day_fc.get("condition", "").lower()

            # Rank candidate pairs for this day's weather
            scored_pairs = []
            for t, b in all_pairs:
                pair_key = (t.id, b.id)
                base_harmony = self._pair_harmony(t, b)
                weather_t = ai_engine.calculate_weather_compatibility(t, temp_c, is_rain)
                weather_b = ai_engine.calculate_weather_compatibility(b, temp_c, is_rain)
                pair_score = base_harmony * 0.45 + (weather_t + weather_b) * 0.35

                # Rotation penalty: penalize wearing the exact same pair again if other pairs exist
                times_used = used_pairs.count(pair_key)
                pair_score -= times_used * 0.40

                # Consecutive wear penalty
                if t.id == last_top_id:
                    pair_score -= 0.15
                if b.id == last_bottom_id:
                    pair_score -= 0.10

                scored_pairs.append(((t, b), pair_score))

            scored_pairs.sort(key=lambda x: x[1], reverse=True)
            chosen_pair, score_val = scored_pairs[0]
            chosen_top, chosen_bottom = chosen_pair
            used_pairs.append((chosen_top.id, chosen_bottom.id))
            last_top_id = chosen_top.id
            last_bottom_id = chosen_bottom.id

            # Determine daily footwear
            daily_shoe = None
            if selected_shoes:
                if is_rain:
                    # Pick rain-safe shoe if available
                    r_shoes = [s for s in selected_shoes if (s.weather_suitability or {}).get("rain_safe", True)]
                    daily_shoe = r_shoes[0] if r_shoes else selected_shoes[0]
                else:
                    daily_shoe = selected_shoes[(day_num - 1) % len(selected_shoes)]

            # Determine daily outerwear
            daily_outer = None
            if selected_outers:
                if temp_c < 14.0 or is_rain:
                    if is_rain:
                        r_outers = [o for o in selected_outers if (o.weather_suitability or {}).get("rain_safe", True)]
                        daily_outer = r_outers[0] if r_outers else selected_outers[0]
                    else:
                        daily_outer = selected_outers[(day_num - 1) % len(selected_outers)]

            day_items = [chosen_top, chosen_bottom]
            if daily_shoe:
                day_items.append(daily_shoe)
            if daily_outer:
                day_items.append(daily_outer)

            item_colors = [it.primary_color for it in day_items if it.primary_color]
            daily_harmony = ai_engine.calculate_color_harmony(item_colors)

            layering_notes = []
            if daily_outer:
                layering_notes.append(f"Layer with {daily_outer.name} for protection")
            if is_rain:
                layering_notes.append("Rain anticipated - weather-resistant garments prioritized")
            if temp_c >= 25.0:
                layering_notes.append("Light breathable layering for warm climate")

            day_entry = {
                "day": day_num,
                "date_offset": day_num - 1,
                "weather": day_fc,
                "item_ids": [it.id for it in day_items],
                "items": [
                    {
                        "id": it.id,
                        "name": it.name,
                        "category": it.category,
                        "primary_color": it.primary_color,
                        "image_url": it.image_url
                    }
                    for it in day_items
                ],
                "harmony_score": round(daily_harmony, 2),
                "style_notes": " · ".join(layering_notes) if layering_notes else f"Harmonized {occasion} outfit"
            }
            schedule.append(day_entry)

            combo_signature = tuple(sorted(it.id for it in day_items))
            if combo_signature not in distinct_combinations:
                distinct_combinations.append(combo_signature)

        # 8. Manifest & Metrics
        all_capsule_items = list(dict.fromkeys(best_tops + best_bottoms + selected_shoes + selected_outers))
        manifest = [
            {
                "id": it.id,
                "name": it.name,
                "category": it.category,
                "primary_color": it.primary_color,
                "image_url": it.image_url,
                "rain_safe": (it.weather_suitability or {}).get("rain_safe", True)
            }
            for it in all_capsule_items
        ]

        metrics = {
            "days": days,
            "total_items": len(all_capsule_items),
            "upperwear_count": len(best_tops),
            "lowerwear_count": len(best_bottoms),
            "footwear_count": len(selected_shoes),
            "outerwear_count": len(selected_outers),
            "distinct_outfits_count": len(distinct_combinations),
            "interchangeability_score": round(max(0.5, best_score), 2),
            "rain_prepared": any((it.weather_suitability or {}).get("rain_safe", True) for it in (selected_outers + selected_shoes)) if has_rain else True,
            "cold_prepared": len(selected_outers) > 0 if needs_outerwear else True
        }

        return {
            "name": f"{days}-Day {occasion.title()} Capsule",
            "days": days,
            "occasion": occasion,
            "item_ids": [it.id for it in all_capsule_items],
            "packing_manifest": manifest,
            "schedule": schedule,
            "metrics": metrics
        }

capsule_engine = CapsuleEngine()

