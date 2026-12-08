"""The issue reels' engine step: locked pieces, ranked reels, live score."""
import pytest

from app.models.user import User
from app.services.ai_engine import ai_engine
from tests.conftest import make_item, make_outfit, make_user, unit


def weather(t=22.0, raining=False):
    return {"temperature": t, "is_raining": raining}


def by_slot(result):
    return {slot: item for item, slot in result["pieces"]}


def test_a_locked_piece_is_kept_even_when_the_weather_would_drop_it(app):
    user = make_user()
    make_item(user, "upperwear")
    jeans = make_item(user, "lowerwear", color="denim", lo=0, hi=28)
    make_item(user, "lowerwear", color="khaki", lo=22, hi=45)  # shorts
    result = ai_engine.generate_outfit(user.id, weather(31), locked={"bottom": jeans})
    assert by_slot(result)["bottom"].id == jeans.id
    assert result["metrics"]["locked_slots"] == ["bottom"]
    assert "bottom" not in result["metrics"]["relaxed_slots"]


def test_the_engine_picks_the_other_slots_around_a_lock(app):
    user = make_user()
    navy = make_item(user, "upperwear", color="navy")
    make_item(user, "upperwear", color="coral")
    tan = make_item(user, "lowerwear", color="tan")
    result = ai_engine.generate_outfit(user.id, weather(20), locked={"bottom": tan})
    assert by_slot(result)["top"].id == navy.id  # navy + tan is the complementary pair


def test_null_keeps_an_optional_slot_empty_and_a_lock_forces_one_in(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    coat = make_item(user, "outerwear", lo=-10, hi=12)
    cap = make_item(user, "accessories", color="coral")
    cold = ai_engine.generate_outfit(user.id, weather(5), locked={"outerwear": None, "accessory": None})
    assert "outerwear" not in by_slot(cold) and "accessory" not in by_slot(cold)
    hot = ai_engine.generate_outfit(user.id, weather(32), locked={"outerwear": coat, "accessory": cap})
    assert by_slot(hot)["outerwear"].id == coat.id and by_slot(hot)["accessory"].id == cap.id


def test_reels_hold_every_piece_best_swap_first(app):
    user = make_user()
    make_item(user, "upperwear", color="navy", emb=unit(0))
    jeans = make_item(user, "lowerwear", color="denim", lo=0, hi=28, emb=unit(0))
    shorts = make_item(user, "lowerwear", color="denim", lo=22, hi=45, emb=unit(0))
    socks = make_item(user, "footwear", color="white")
    socks.subcategory = "socks"
    make_item(user, "footwear", color="black")
    result = ai_engine.generate_outfit(user.id, weather(18))
    reels = result["reels"]
    assert reels["bottom"] == [jeans.id, shorts.id]  # 18 °C: jeans first, shorts next
    assert reels["bottom"][0] == by_slot(result)["bottom"].id
    assert socks.id not in reels["footwear"]  # shoes win over socks on the reel too
    assert set(reels) == set(by_slot(result))


def test_score_line_matches_the_generated_score(app):
    user = make_user()
    make_item(user, "upperwear", color="navy", emb=unit(0))
    make_item(user, "lowerwear", color="tan", emb=unit(1))
    result = ai_engine.generate_outfit(user.id, weather(20))
    pieces = [item for item, _ in result["pieces"]]
    assert ai_engine.score_line(user.id, weather(20), pieces)["score"] == pytest.approx(result["score"], abs=0.002)


def test_a_look_you_built_is_not_penalised_as_a_repeat(app):
    user = make_user()
    top = make_item(user, "upperwear", color="navy")
    bottom = make_item(user, "lowerwear", color="tan")
    first = ai_engine.generate_outfit(user.id, weather(20))
    make_outfit(user, [item for item, _ in first["pieces"]])  # the cover you're looking at
    live = ai_engine.score_line(user.id, weather(20), [top, bottom])
    assert live["recent_penalty"] == 0
    saved = ai_engine.generate_outfit(user.id, weather(20), locked={
        "top": top, "bottom": bottom, "footwear": None, "outerwear": None, "accessory": None})
    assert saved["metrics"]["recent_penalty"] == 0
    assert saved["score"] == pytest.approx(live["score"], abs=0.002)
    spun = ai_engine.generate_outfit(user.id, weather(20), locked={"bottom": bottom})
    assert spun["metrics"]["recent_penalty"] > 0  # Spin still avoids repeats


# --- API ---------------------------------------------------------------------

def _me():
    return User.query.filter_by(email="testuser@fittr.dev").one()


def test_generate_with_a_lock_returns_it_and_the_reels(client, auth_headers):
    me = _me()
    make_item(me, "upperwear")
    jeans = make_item(me, "lowerwear", color="denim")
    make_item(me, "lowerwear", color="khaki")
    res = client.post("/api/outfits/generate", headers=auth_headers,
                      json={"lat": 1.0, "lon": 2.0, "locked": {"bottom": jeans.id}})
    assert res.status_code == 201
    body = res.get_json()
    bottom = [i for i in body["outfit"]["items"] if i["slot"] == "bottom"][0]
    assert bottom["id"] == jeans.id
    assert body["reels"]["bottom"][0] == jeans.id and len(body["reels"]["bottom"]) == 2


def test_locking_someone_elses_item_is_a_404(client, auth_headers):
    other = make_user("other@fittr.dev")
    theirs = make_item(other, "lowerwear")
    me = _me()
    make_item(me, "upperwear")
    make_item(me, "lowerwear")
    res = client.post("/api/outfits/generate", headers=auth_headers,
                      json={"lat": 1.0, "lon": 2.0, "locked": {"bottom": theirs.id}})
    assert res.status_code == 404
    res = client.post("/api/outfits/score", headers=auth_headers,
                      json={"lat": 1.0, "lon": 2.0, "items": {"bottom": theirs.id}})
    assert res.status_code == 404


def test_a_piece_in_the_wrong_slot_is_a_400(client, auth_headers):
    me = _me()
    top = make_item(me, "upperwear")
    make_item(me, "lowerwear")
    res = client.post("/api/outfits/generate", headers=auth_headers,
                      json={"lat": 1.0, "lon": 2.0, "locked": {"bottom": top.id}})
    assert res.status_code == 400
    res = client.post("/api/outfits/generate", headers=auth_headers,
                      json={"lat": 1.0, "lon": 2.0, "locked": {"top": None}})
    assert res.status_code == 400


def test_score_endpoint_is_read_only(client, auth_headers):
    me = _me()
    top = make_item(me, "upperwear", color="navy")
    bottom = make_item(me, "lowerwear", color="tan")
    res = client.post("/api/outfits/score", headers=auth_headers,
                      json={"lat": 1.0, "lon": 2.0, "items": {"top": top.id, "bottom": bottom.id}})
    assert res.status_code == 200
    body = res.get_json()
    assert body["score"] == body["metrics"]["score"]
    assert {"color_harmony", "weather_fit", "preference_similarity"} <= set(body["metrics"])
    assert client.get("/api/outfits/history", headers=auth_headers).get_json()["history"] == []


def test_score_needs_a_signed_in_user(client):
    assert client.post("/api/outfits/score", json={"items": {"top": "x"}}).status_code == 401
