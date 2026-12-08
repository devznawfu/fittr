import io

import requests
from PIL import Image

from tests.conftest import CEBU_LOCATION, FakeHTTPResponse, open_meteo_payload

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
        "lat": 14.5995, "lon": 120.9842,
        "occasion": "casual"
    })
    assert gen_res.status_code == 201
    outfit = gen_res.get_json()["outfit"]
    assert "id" in outfit
    assert len(outfit["item_ids"]) >= 1

    outfit_id = outfit["id"]

    # Submit feedback 'worn'
    fb_res = client.post(f"/api/outfits/{outfit_id}/feedback", headers=auth_headers, json={
        "action": "worn",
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

def test_weather_layering_logic(client, auth_headers, weather_stub):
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
    # (Different coordinates per call, so the 10-minute weather cache doesn't
    # return the first reading.)
    weather_stub.forecast = FakeHTTPResponse(200, open_meteo_payload(temperature=8.0, weather_code=3))
    cold_res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 52.52, "lon": 13.41})
    assert cold_res.status_code == 201
    cold_outfit = cold_res.get_json()["outfit"]
    cold_categories = [it["category"] for it in cold_outfit["items"]]
    assert "outerwear" in cold_categories

    # Warm weather (28°C) should not mandate outerwear
    weather_stub.forecast = FakeHTTPResponse(200, open_meteo_payload(temperature=28.0, weather_code=0))
    warm_res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 14.5995, "lon": 120.9842})
    assert warm_res.status_code == 201
    warm_outfit = warm_res.get_json()["outfit"]
    warm_categories = [it["category"] for it in warm_outfit["items"]]
    assert "outerwear" not in warm_categories


def test_generate_uses_server_weather_not_client_weather(client, auth_headers, weather_stub):
    seed_closet(client, auth_headers)
    weather_stub.forecast = FakeHTTPResponse(200, open_meteo_payload(
        temperature=17.0, weather_code=53, precipitation=0.0,
    ))
    res = client.post("/api/outfits/generate", headers=auth_headers, json={
        "lat": 14.5995, "lon": 120.9842,
        "weather": {"temperature": 40.0, "condition": "Clear", "is_raining": False},  # ignored
    })
    assert res.status_code == 201
    ctx = res.get_json()["outfit"]["weather_context"]
    assert ctx["temperature"] == 17.0
    assert ctx["condition"] == "Drizzle"
    assert ctx["is_raining"] is True       # rain now actually reaches the engine


def test_generate_without_location_asks_for_one(client, auth_headers, weather_stub):
    seed_closet(client, auth_headers)
    res = client.post("/api/outfits/generate", headers=auth_headers, json={"occasion": "casual"})
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "LOCATION_REQUIRED"


def test_generate_uses_saved_city(client, auth_headers, weather_stub):
    seed_closet(client, auth_headers)
    client.patch("/api/users/me", headers=auth_headers, json={"home_location": CEBU_LOCATION})
    res = client.post("/api/outfits/generate", headers=auth_headers, json={})
    assert res.status_code == 201
    assert res.get_json()["outfit"]["weather_context"]["location"] == "Cebu City"


def test_generate_when_weather_is_down_is_502(client, auth_headers, weather_stub):
    seed_closet(client, auth_headers)
    weather_stub.forecast = requests.Timeout("slow")
    res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 1.0, "lon": 2.0})
    assert res.status_code == 502
    assert res.get_json()["error"]["code"] == "WEATHER_UNAVAILABLE"


def test_score_breakdown_is_stored_with_the_outfit(client, auth_headers, weather_stub):
    """The Result receipt reads the breakdown after a reload, not only from /generate."""
    seed_closet(client, auth_headers)
    gen = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 14.6, "lon": 120.98})
    assert gen.status_code == 201
    generated = gen.get_json()["outfit"]["metrics"]
    for key in ("color_harmony", "color_rule", "weather_fit", "preference_similarity",
                "rejected_pair_penalty", "recent_penalty", "score"):
        assert key in generated

    outfit_id = gen.get_json()["outfit"]["id"]
    again = client.get(f"/api/outfits/{outfit_id}", headers=auth_headers).get_json()["outfit"]
    assert again["metrics"] == generated

    history = client.get("/api/outfits/history", headers=auth_headers).get_json()["history"]
    assert history[0]["metrics"] == generated


def test_is_favorite_must_be_a_real_boolean(client, auth_headers):
    """bool("false") is True: a string must be refused, not read as yes."""
    from app.models.user import User
    from tests.conftest import make_item, make_outfit
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    outfit = make_outfit(user, [make_item(user, "upperwear"), make_item(user, "lowerwear")])
    resp = client.post("/api/outfits/favorites", headers=auth_headers,
                       json={"outfit_id": outfit.id, "is_favorite": "false"})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "VALIDATION_ERROR"
    ok = client.post("/api/outfits/favorites", headers=auth_headers, json={"outfit_id": outfit.id, "is_favorite": True})
    assert ok.status_code == 200 and ok.get_json()["outfit"]["is_favorite"] is True
