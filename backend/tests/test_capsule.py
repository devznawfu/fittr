import io
from PIL import Image

def create_test_image(color=(226, 125, 96), size=(200, 200)):
    buf = io.BytesIO()
    img = Image.new("RGBA", size, color)
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf

def seed_rich_closet(client, auth_headers):
    # Tops (4 tops)
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((245, 245, 245)), "white_tee.png", "image/png"), "name": "White Linen Tee", "category": "upperwear", "primary_color": "white"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((226, 125, 96)), "terracotta_shirt.png", "image/png"), "name": "Terracotta Overshirt", "category": "upperwear", "primary_color": "terracotta"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((133, 163, 137)), "sage_top.png", "image/png"), "name": "Sage Blouse", "category": "upperwear", "primary_color": "sage"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((25, 25, 25)), "black_knit.png", "image/png"), "name": "Black Knit Sweater", "category": "upperwear", "primary_color": "black"},
        content_type="multipart/form-data"
    )

    # Bottoms (3 bottoms)
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((40, 50, 80)), "denim.png", "image/png"), "name": "Classic Denim", "category": "lowerwear", "primary_color": "denim"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((240, 235, 220)), "cream_chinos.png", "image/png"), "name": "Cream Linen Chinos", "category": "lowerwear", "primary_color": "cream"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((30, 30, 30)), "black_trousers.png", "image/png"), "name": "Pleated Black Trousers", "category": "lowerwear", "primary_color": "black"},
        content_type="multipart/form-data"
    )

    # Footwear (2 shoes)
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((250, 250, 250)), "white_sneakers.png", "image/png"), "name": "Minimal White Sneakers", "category": "footwear", "primary_color": "white"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((80, 50, 30)), "leather_boots.png", "image/png"), "name": "Waterproof Leather Boots", "category": "footwear", "primary_color": "brown"},
        content_type="multipart/form-data"
    )

    # Outerwear (1 rain-safe coat)
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((50, 60, 45)), "rain_parka.png", "image/png"), "name": "Olive Weatherproof Parka", "category": "outerwear", "primary_color": "olive"},
        content_type="multipart/form-data"
    )

def test_weekend_trip_3day_capsule(client, auth_headers):
    seed_rich_closet(client, auth_headers)

    res = client.post("/api/outfits/capsule", headers=auth_headers, json={
        "days": 3,
        "occasion": "casual",
        "forecast": [
            {"day": 1, "temperature": 22.0, "condition": "Sunny", "is_raining": False},
            {"day": 2, "temperature": 21.0, "condition": "Partly Cloudy", "is_raining": False},
            {"day": 3, "temperature": 20.0, "condition": "Clear", "is_raining": False}
        ]
    })
    assert res.status_code == 201
    capsule = res.get_json()["capsule"]
    assert capsule["days"] == 3

    metrics = capsule["metrics"]
    # Spec scenario: no more than 3 upperwear, 2 lowerwear, and 1 footwear
    assert metrics["upperwear_count"] <= 3
    assert metrics["lowerwear_count"] <= 2
    assert metrics["footwear_count"] <= 1
    assert metrics["distinct_outfits_count"] >= 3

    # Schedule validation
    schedule = capsule["schedule"]
    assert len(schedule) == 3
    for day in schedule:
        assert "weather" in day
        assert "items" in day
        assert len(day["items"]) >= 2  # Top + Bottom (+ Footwear)

    # Manifest validation
    manifest = capsule["packing_manifest"]
    assert len(manifest) >= 4  # e.g. 2-3 tops, 2 bottoms, 1 shoe
    manifest_categories = {it["category"] for it in manifest}
    assert "upperwear" in manifest_categories
    assert "lowerwear" in manifest_categories

    # Retrieve capsule by ID
    capsule_id = capsule["id"]
    get_res = client.get(f"/api/outfits/capsule/{capsule_id}", headers=auth_headers)
    assert get_res.status_code == 200
    retrieved = get_res.get_json()["capsule"]
    assert retrieved["id"] == capsule_id
    assert len(retrieved["packing_manifest"]) == len(manifest)
    assert len(retrieved["schedule"]) == 3

def test_rain_forecasted_itinerary_includes_weather_gear(client, auth_headers):
    # Spec: GIVEN rain is predicted on day 2 of a 4-day itinerary
    # WHEN the capsule is formulated
    # THEN the system SHALL include at least one rain-safe outer layer or weather-resistant footwear piece.
    seed_rich_closet(client, auth_headers)

    res = client.post("/api/outfits/capsule", headers=auth_headers, json={
        "days": 4,
        "occasion": "travel",
        "forecast": [
            {"day": 1, "temperature": 19.0, "condition": "Overcast", "is_raining": False},
            {"day": 2, "temperature": 16.0, "condition": "Overcast", "is_raining": True},
            {"day": 3, "temperature": 18.0, "condition": "Cloudy", "is_raining": False},
            {"day": 4, "temperature": 20.0, "condition": "Sunny", "is_raining": False}
        ]
    })
    assert res.status_code == 201
    capsule = res.get_json()["capsule"]
    manifest = capsule["packing_manifest"]

    # Verify rain-safe gear is included
    rain_safe_items = [it for it in manifest if it.get("rain_safe", False) or it.get("category") in ("outerwear", "footwear")]
    assert len(rain_safe_items) >= 1
    assert capsule["metrics"]["rain_prepared"] is True



def test_capsule_packs_shoes_not_socks(app):
    # Socks never stand in for shoes (same rule as the outfit engine).
    from app.models.base import db
    from app.services.capsule_engine import capsule_engine
    from tests.conftest import make_item, make_user

    user = make_user("capsule-socks@fittr.dev")
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    # Rain makes the rain-safe socks the tempting pick over canvas sneakers.
    socks = make_item(user, "footwear", color="navy", rain_safe=True)
    socks.subcategory = "socks"
    shoe = make_item(user, "footwear", color="white", rain_safe=False)
    shoe.subcategory = "sneakers"
    db.session.commit()
    rain = [{"day": d, "temperature": 20.0, "condition": "Rain", "is_raining": True} for d in (1, 2)]
    result = capsule_engine.generate_capsule(user.id, days=2, forecast=rain)
    packed = {it["id"] for it in result["packing_manifest"]}
    assert shoe.id in packed and socks.id not in packed


def _dress_closet(email):
    """A casual and a dressy version of each piece, at the same 10-30 C range."""
    from app.models.base import db
    from tests.conftest import make_item, make_user

    user = make_user(email)
    pieces = {}
    for key, category, sub, color, tags in (
        ("tee", "upperwear", "t-shirt", "white", ["casual", "streetwear"]),
        ("shirt", "upperwear", "shirt", "white", ["classic", "smart-casual"]),
        ("jeans", "lowerwear", "jeans", "navy", ["casual"]),
        ("trousers", "lowerwear", "pants", "black", ["classic"]),
        ("sneakers", "footwear", "sneakers", "white", ["casual"]),
        ("oxfords", "footwear", "dress shoes", "black", ["classic"]),
        ("blazer", "outerwear", "blazer", "navy", ["classic", "smart-casual"]),
    ):
        it = make_item(user, category, color=color, tags=tags)
        it.subcategory = sub
        pieces[key] = it
    db.session.commit()
    return user, pieces


def test_each_day_is_dressed_for_its_own_occasion(app):
    from app.services.capsule_engine import capsule_engine

    user, p = _dress_closet("capsule-occasions@fittr.dev")
    forecast = [
        {"day": 1, "temperature": 22.0, "is_raining": False, "occasion": "casual"},
        {"day": 2, "temperature": 22.0, "is_raining": False, "occasion": "formal"},
        {"day": 3, "temperature": 22.0, "is_raining": False, "occasion": "travel"},
    ]
    result = capsule_engine.generate_capsule(user.id, days=3, forecast=forecast)
    by_day = {d["day"]: d for d in result["schedule"]}
    worn = {day: set(d["item_ids"]) for day, d in by_day.items()}

    assert [by_day[d]["occasion"] for d in (1, 2, 3)] == ["casual", "formal", "travel"]
    # Formal: shirt, trousers, dress shoes and the blazer (22 C, under 26).
    assert {p["shirt"].id, p["trousers"].id, p["oxfords"].id, p["blazer"].id} <= worn[2]
    # Casual and transit: the tee and sneakers, no blazer.
    for day in (1, 3):
        assert {p["tee"].id, p["sneakers"].id} <= worn[day]
        assert p["blazer"].id not in worn[day]
    assert result["name"] == "3-Day Mixed Capsule"
    assert result["occasion"] == "mixed"


def test_a_day_without_an_occasion_takes_the_trips(app):
    from app.services.capsule_engine import capsule_engine

    user, p = _dress_closet("capsule-trip-occasion@fittr.dev")
    forecast = [{"day": d, "temperature": 22.0, "is_raining": False} for d in (1, 2)]
    result = capsule_engine.generate_capsule(user.id, days=2, occasion="work", forecast=forecast)
    assert all(d["occasion"] == "work" for d in result["schedule"])
    assert result["name"] == "2-Day Work Capsule"
    assert all(p["oxfords"].id in d["item_ids"] for d in result["schedule"])


def test_capsule_api_takes_a_per_day_occasion(client, auth_headers):
    seed_rich_closet(client, auth_headers)
    forecast = [
        {"day": 1, "temperature": 24, "is_raining": False, "occasion": "travel"},
        {"day": 2, "temperature": 24, "is_raining": False, "occasion": "work"},
    ]
    res = client.post("/api/outfits/capsule", headers=auth_headers, json={"days": 2, "forecast": forecast})
    assert res.status_code == 201
    capsule = res.get_json()["capsule"]
    assert [d["occasion"] for d in capsule["schedule"]] == ["travel", "work"]
    assert capsule["occasion"] == "mixed"

    bad = [{"day": 1, "temperature": 24, "occasion": "party"}]
    res = client.post("/api/outfits/capsule", headers=auth_headers, json={"days": 2, "forecast": bad})
    assert res.status_code == 400


def test_occasion_fit_rules():
    from types import SimpleNamespace as P
    from app.services.occasion import occasion_fit

    shirt = P(subcategory="shirt", style_tags=["classic"])
    tee = P(subcategory="t-shirt", style_tags=["casual"])
    assert occasion_fit(shirt, "formal") > 0.8 > 0.5 > occasion_fit(tee, "formal")
    assert occasion_fit(tee, "casual") > occasion_fit(shirt, "casual")
    # A heuristic-tagged piece with no subcategory or tags is neutral.
    assert occasion_fit(P(subcategory=None, style_tags=None), "work") == 0.5
