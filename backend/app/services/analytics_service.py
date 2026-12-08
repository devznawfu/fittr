from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Optional
from app.models.item import Item, VALID_CATEGORIES
from app.models.outfit import Outfit
from app.cv.naming import is_automatic_name

class WardrobeAnalyticsService:
    """
    Computes wardrobe utilization rates, item wear rankings,
    dormant piece identification, and palette distributions.
    """

    @staticmethod
    def _generate_styling_prompt(item: Item) -> str:
        cat = (item.category or "").lower()
        color = item.color or "classic"
        # Unnamed uploads keep the API default; talk about what the piece is.
        name = (item.name or "").strip()
        if name.lower() in ("", "new garment", "untitled garment"):
            name = item.subcategory or "piece"
        elif is_automatic_name(name, item.color, item.subcategory, item.category):
            name = name[0].lower() + name[1:]  # "Cream jacket" mid-sentence
        # Automatic names already carry the color ("cream jacket"): say it once.
        piece = name if color.lower() in name.lower().split() else f"{color} {name}"

        if cat == "upperwear":
            return f"Pair this {piece} with your favorite neutral bottoms for an easy refresh."
        elif cat == "lowerwear":
            return f"Rediscover this {name} with a relaxed crisp tee or tonal overshirt."
        elif cat == "outerwear":
            return f"Layer this {piece} during cool weather evenings."
        elif cat == "footwear":
            return f"Step out in these {name} paired with tailored casuals."
        return f"Bring this underutilized {name} back into rotation with your go-to wardrobe essentials."

    def get_wardrobe_analytics(self, user_id: str, days_window: int = 30) -> Dict[str, Any]:
        now_ts = datetime.now(timezone.utc)
        items = Item.ready_for(user_id).all()
        total_items = len(items)

        def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
            if dt is None:
                return None
            if dt.tzinfo is None:
                return dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)

        # 1. Utilization Rate across windows (30d, 90d, 365d)
        windows = [30, 90, 365]
        utilization_by_window = {}
        for w in windows:
            cutoff = now_ts - timedelta(days=w)
            worn_count_w = sum(
                1 for it in items
                if it.wear_count > 0 and it.last_worn_at and _to_utc(it.last_worn_at) >= cutoff
            )
            rate_w = round((worn_count_w / total_items * 100.0), 1) if total_items > 0 else 0.0
            utilization_by_window[f"{w}d"] = {
                "window_days": w,
                "worn_items": worn_count_w,
                "total_items": total_items,
                "utilization_rate": rate_w
            }

        # Active window calculation
        active_window = max(1, int(days_window))
        active_cutoff = now_ts - timedelta(days=active_window)
        active_worn_count = sum(
            1 for it in items
            if it.wear_count > 0 and it.last_worn_at and _to_utc(it.last_worn_at) >= active_cutoff
        )
        active_rate = round((active_worn_count / total_items * 100.0), 1) if total_items > 0 else 0.0

        # 2. Garment Wear Frequency Ranking
        most_worn_sorted = sorted(
            items,
            key=lambda x: (x.wear_count or 0, _to_utc(x.last_worn_at).timestamp() if x.last_worn_at else 0),
            reverse=True
        )
        least_worn_sorted = sorted(
            items,
            key=lambda x: (x.wear_count or 0, _to_utc(x.last_worn_at).timestamp() if x.last_worn_at else 0)
        )

        def format_garment(it: Item) -> Dict[str, Any]:
            return {
                "id": it.id,
                "name": it.name,
                "category": it.category,
                "color": it.color,
                "wear_count": it.wear_count or 0,
                "last_worn_at": it.last_worn_at.isoformat() if it.last_worn_at else None,
                "image_url": it.image_url
            }

        most_worn = [format_garment(it) for it in most_worn_sorted[:10]]
        least_worn = [format_garment(it) for it in least_worn_sorted[:10]]

        # 3. Dormant Garment Discovery (zero wears in preceding 60 days)
        dormant_cutoff = now_ts - timedelta(days=60)
        dormant_items = []
        for it in items:
            is_dormant = False
            if (it.wear_count or 0) == 0:
                is_dormant = True
            elif it.last_worn_at is None:
                is_dormant = True
            elif _to_utc(it.last_worn_at) < dormant_cutoff:
                is_dormant = True

            if is_dormant:
                g_dict = format_garment(it)
                g_dict["styling_prompt"] = self._generate_styling_prompt(it)
                dormant_items.append(g_dict)

        # 4. Category & Color Distribution
        category_counts: Dict[str, int] = {}
        for cat in VALID_CATEGORIES:
            category_counts[cat] = 0
        for it in items:
            cat = it.category or "other"
            category_counts[cat] = category_counts.get(cat, 0) + 1

        category_distribution = [
            {
                "category": cat,
                "count": count,
                "percentage": round((count / total_items * 100.0), 1) if total_items > 0 else 0.0
            }
            for cat, count in category_counts.items()
        ]

        color_counts: Dict[str, int] = {}
        for it in items:
            col = (it.color or "neutral").lower().strip()
            color_counts[col] = color_counts.get(col, 0) + 1

        color_distribution = sorted(
            [
                {
                    "color": col,
                    "count": count,
                    "percentage": round((count / total_items * 100.0), 1) if total_items > 0 else 0.0
                }
                for col, count in color_counts.items()
            ],
            key=lambda x: x["count"],
            reverse=True
        )

        total_wears = sum(it.wear_count or 0 for it in items)

        return {
            "window_days": active_window,
            "utilization_rate": active_rate,
            "worn_items_count": active_worn_count,
            "total_items": total_items,
            "total_wears": total_wears,
            "dormant_count": len(dormant_items),
            "windows": utilization_by_window,
            "most_worn": most_worn,
            "least_worn": least_worn,
            "dormant_items": dormant_items,
            "category_distribution": category_distribution,
            "color_distribution": color_distribution
        }

analytics_service = WardrobeAnalyticsService()

