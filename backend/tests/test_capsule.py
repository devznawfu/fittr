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
