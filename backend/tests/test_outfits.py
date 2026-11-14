import io
from PIL import Image

def create_test_image(color=(226, 125, 96), size=(200, 200)):
    buf = io.BytesIO()
    img = Image.new("RGBA", size, color)
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf

def seed_closet(client, auth_headers):
    # Upload top
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((245, 245, 245)), "top.png", "image/png"), "name": "Linen Top", "category": "upperwear"},
        content_type="multipart/form-data"
    )
    # Upload bottom
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((25, 25, 25)), "bottom.png", "image/png"), "name": "Dark Trousers", "category": "lowerwear"},
        content_type="multipart/form-data"
    )

def test_outfit_generation_and_feedback(client, auth_headers):
    seed_closet(client, auth_headers)

    gen_res = client.post("/api/outfits/generate", headers=auth_headers, json={
        "weather": {
            "temperature": 22.5,
            "condition": "Pleasant",
            "rain_probability": 0.0,
            "wind_speed": 6.0
        },
        "occasion": "casual"
    })
    assert gen_res.status_code == 201
    outfit = gen_res.get_json()["outfit"]
    assert "id" in outfit
    assert len(outfit["item_ids"]) >= 1

    outfit_id = outfit["id"]

    # Submit feedback 'worn'
    fb_res = client.post(f"/api/outfits/{outfit_id}/feedback", headers=auth_headers, json={
        "status": "worn",
        "feedback_notes": "Very comfortable pairing"
    })
    assert fb_res.status_code == 200
    assert fb_res.get_json()["outfit"]["status"] == "worn"

    # Verify wear_count incremented on items
    item_id = outfit["item_ids"][0]
    itm_res = client.get(f"/api/items/{item_id}", headers=auth_headers)
    assert itm_res.status_code == 200
    assert itm_res.get_json()["item"]["wear_count"] >= 1
    assert itm_res.get_json()["item"]["last_worn_at"] is not None

    # Favorite toggle
    fav_res = client.post("/api/outfits/favorites", headers=auth_headers, json={
        "outfit_id": outfit_id,
        "is_favorite": True
    })
    assert fav_res.status_code == 200
    assert fav_res.get_json()["outfit"]["is_favorite"] is True

    # List favorites
    list_fav = client.get("/api/outfits/favorites", headers=auth_headers)
    assert list_fav.status_code == 200
    assert len(list_fav.get_json()["favorites"]) == 1

    # List history
    hist_res = client.get("/api/outfits/history", headers=auth_headers)
    assert hist_res.status_code == 200
    assert len(hist_res.get_json()["history"]) >= 1

def test_feedback_decay_math():
    from app.services.ai_engine import compute_feedback_decay
    # Day 0: full weight 1.0
    assert round(compute_feedback_decay(0.0, half_life_days=30.0), 3) == 1.0
    # Day 30: exactly half 0.5
    assert round(compute_feedback_decay(30.0, half_life_days=30.0), 2) == 0.5
    # Day 60: quarter 0.25
    assert round(compute_feedback_decay(60.0, half_life_days=30.0), 2) == 0.25

def test_advanced_color_harmony():
    from app.services.ai_engine import ai_engine
    # Split-complementary (olive + rust)
    split_score = ai_engine.calculate_color_harmony(["olive", "rust"])
    assert split_score >= 0.85

    # Neutral balancing (terracotta top with black and white)
    neutral_balanced = ai_engine.calculate_color_harmony(["terracotta", "black", "white"])
    assert neutral_balanced >= 0.85

    # Triadic harmony
    triadic = ai_engine.calculate_color_harmony(["navy", "terracotta", "olive"])
    assert triadic >= 0.80

def test_weather_layering_logic(client, auth_headers):
    # Upload top, bottom, and outerwear
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((245, 245, 245)), "base_top.png", "image/png"), "name": "Cotton Tee", "category": "upperwear"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((25, 25, 25)), "denim.png", "image/png"), "name": "Jeans", "category": "lowerwear"},
        content_type="multipart/form-data"
    )
    client.post(
        "/api/items",
        headers={"Authorization": auth_headers["Authorization"]},
        data={"file": (create_test_image((20, 30, 65)), "jacket.png", "image/png"), "name": "Heavy Coat", "category": "outerwear"},
        content_type="multipart/form-data"
    )

    # Cold weather (8°C) should include outerwear
    cold_res = client.post("/api/outfits/generate", headers=auth_headers, json={
        "weather": {"temperature": 8.0, "condition": "Cold"}
    })
    assert cold_res.status_code == 201
    cold_outfit = cold_res.get_json()["outfit"]
    cold_categories = [it["category"] for it in cold_outfit["items"]]
    assert "outerwear" in cold_categories

    # Warm weather (28°C) should not mandate outerwear
    warm_res = client.post("/api/outfits/generate", headers=auth_headers, json={
        "weather": {"temperature": 28.0, "condition": "Sunny"}
    })
    assert warm_res.status_code == 201
    warm_outfit = warm_res.get_json()["outfit"]
    warm_categories = [it["category"] for it in warm_outfit["items"]]
    assert "outerwear" not in warm_categories

