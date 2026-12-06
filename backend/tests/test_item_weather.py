"""Correcting a garment's tags keeps its weather range consistent
(CLAUDE.md section 7.3 lookup; known problem #17)."""
from app.models.base import db
from app.models.item import Item

def _make_ready_item(user_id, category="upperwear", sub="t-shirt"):
    item = Item(user_id=user_id, name="Tee", category=category, subcategory=sub, color="white",
                raw_image_key=f"raw/{user_id}/t.png",
                weather_suitability={"min_temp": 18, "max_temp": 40, "rain_safe": True})
    db.session.add(item)
    db.session.commit()
    return item


def _user_id(client, headers):
    return client.get("/api/users/me", headers=headers).get_json()["user"]["id"]


def test_correcting_the_subcategory_updates_the_weather_range(client, auth_headers):
    item = _make_ready_item(_user_id(client, auth_headers))
    res = client.patch(f"/api/items/{item.id}", headers=auth_headers,
                       json={"category": "outerwear", "subcategory": "coat"})
    assert res.status_code == 200
    assert res.get_json()["item"]["weather_suitability"] == {"min_temp": -20, "max_temp": 12, "rain_safe": True}


def test_an_explicit_weather_range_wins(client, auth_headers):
    item = _make_ready_item(_user_id(client, auth_headers))
    wanted = {"min_temp": 5, "max_temp": 25, "rain_safe": False}
    res = client.patch(f"/api/items/{item.id}", headers=auth_headers,
                       json={"subcategory": "coat", "weather_suitability": wanted})
    assert res.get_json()["item"]["weather_suitability"] == wanted


def test_renaming_keeps_the_weather_range(client, auth_headers):
    item = _make_ready_item(_user_id(client, auth_headers))
    res = client.patch(f"/api/items/{item.id}", headers=auth_headers, json={"name": "Fave tee"})
    assert res.get_json()["item"]["weather_suitability"]["min_temp"] == 18
