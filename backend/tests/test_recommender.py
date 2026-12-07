from datetime import datetime, timedelta, timezone

import pytest

from app.models.base import db
from app.models.outfit import OutfitFeedback
from app.models.preference import UserPreferenceVector
from app.models.user import User
from app.services import candidates
from app.services.ai_engine import ai_engine, color_harmony_with_rule, rejected_pair_weights, weather_fit
from tests.conftest import make_item, make_outfit, make_user, unit

NOW = datetime.now(timezone.utc)


def weather(t=22.0, raining=False):
    return {"temperature": t, "is_raining": raining}


def by_slot(result):
    return {slot: item for item, slot in result["pieces"]}


def piece_ids(result):
    return {item.id for item, _ in result["pieces"]}


def save(user, result, created_at=None):
    return make_outfit(user, [item for item, _ in result["pieces"]], created_at=created_at)


def reject(outfit, created_at):
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=outfit.user_id, action="reject", created_at=created_at))
    db.session.commit()


def test_weather_fit_is_best_in_the_middle_of_the_range(app):
    user = make_user()
    item = make_item(user, "upperwear", lo=10, hi=30)
    assert weather_fit(item, 20, False) == pytest.approx(1.0)
    assert weather_fit(item, 10, False) == pytest.approx(0.7)
    assert weather_fit(item, 5, False) == pytest.approx(0.3)
    suede = make_item(user, "upperwear", lo=10, hi=30, rain_safe=False)
    assert weather_fit(suede, 20, True) == pytest.approx(0.65)


def test_filter_keeps_items_that_suit_the_temperature(app):
    user = make_user()
    make_item(user, "upperwear", lo=25, hi=40)
    knit = make_item(user, "upperwear", lo=0, hi=20)
    make_item(user, "lowerwear", lo=0, hi=40)
    result = ai_engine.generate_outfit(user.id, weather(12))
    assert by_slot(result)["top"].id == knit.id
    assert result["metrics"]["relaxed_slots"] == []


def test_rain_drops_items_that_are_not_rain_safe(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    make_item(user, "footwear", rain_safe=False)
    boots = make_item(user, "footwear", rain_safe=True)
    result = ai_engine.generate_outfit(user.id, weather(20, raining=True))
    assert by_slot(result)["footwear"].id == boots.id


def test_an_empty_required_slot_is_relaxed_and_reported(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    suede = make_item(user, "footwear", rain_safe=False)
    result = ai_engine.generate_outfit(user.id, weather(20, raining=True))
    assert by_slot(result)["footwear"].id == suede.id
    assert result["metrics"]["relaxed_slots"] == ["footwear"]


def test_outerwear_is_required_below_14(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    make_item(user, "outerwear", lo=0, hi=18)
    assert "outerwear" in by_slot(ai_engine.generate_outfit(user.id, weather(10)))


def test_outerwear_is_left_out_above_26(app):
    user = make_user()
    make_item(user, "upperwear", lo=10, hi=40)
    make_item(user, "lowerwear", lo=10, hi=40)
    make_item(user, "outerwear", lo=0, hi=40)
    assert "outerwear" not in by_slot(ai_engine.generate_outfit(user.id, weather(28)))


def test_needs_a_top_and_a_bottom(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "footwear")
    assert ai_engine.generate_outfit(user.id, weather()) is None


def test_score_is_the_section_8_formula(app):
    user = make_user()
    make_item(user, "upperwear", color="navy", emb=unit(0))
    make_item(user, "lowerwear", color="tan", emb=unit(1))
    make_item(user, "footwear", color="brown", emb=unit(0))
    m = ai_engine.generate_outfit(user.id, weather(20))["metrics"]
    expected = (0.40 * m["color_harmony"] + 0.30 * m["weather_fit"] + 0.30 * m["preference_similarity"]
                - m["rejected_pair_penalty"] - m["recent_penalty"])
    assert m["score"] == pytest.approx(expected, abs=0.002)
    assert {"color_rule", "cold_start", "relaxed_slots", "combinations_scored"} <= set(m)


def test_mixing_again_gives_the_next_best_outfit(app):
    user = make_user()
    for _ in range(2):
        make_item(user, "upperwear")
        make_item(user, "lowerwear")
    first = ai_engine.generate_outfit(user.id, weather(20))
    save(user, first)
    second = ai_engine.generate_outfit(user.id, weather(20))
    assert piece_ids(second) != piece_ids(first)
    assert second["metrics"]["recent_penalty"] < 0.30


def test_outfits_older_than_a_day_are_not_recent(app):
    user = make_user()
    for _ in range(2):
        make_item(user, "upperwear")
        make_item(user, "lowerwear")
    first = ai_engine.generate_outfit(user.id, weather(20))
    save(user, first, created_at=NOW - timedelta(days=2))
    second = ai_engine.generate_outfit(user.id, weather(20))
    assert piece_ids(second) == piece_ids(first)
    assert second["metrics"]["recent_penalty"] == 0


def test_rejected_pairs_are_avoided(app):
    user = make_user()
    a = make_item(user, "upperwear")
    b = make_item(user, "upperwear")
    c = make_item(user, "lowerwear")
    reject(make_outfit(user, [a, c], created_at=NOW - timedelta(days=2)), NOW - timedelta(days=2))
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert by_slot(result)["top"].id == b.id
    assert result["metrics"]["rejected_pair_penalty"] == 0


def test_rejected_pair_penalty_halves_every_30_days(app):
    user = make_user()
    a = make_item(user, "upperwear")
    c = make_item(user, "lowerwear")
    reject(make_outfit(user, [a, c], created_at=NOW - timedelta(days=30)), NOW - timedelta(days=30))
    assert rejected_pair_weights(user.id, NOW)[frozenset((a.id, c.id))] == pytest.approx(0.25, abs=0.01)


def test_cold_start_prefers_items_near_the_wardrobe_mean(app):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    make_item(user, "upperwear", emb=unit(1))
    make_item(user, "lowerwear", emb=unit(0))
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert by_slot(result)["top"].id == a.id
    assert result["metrics"]["cold_start"] is True


def test_a_stored_preference_vector_steers_the_pick(app):
    user = make_user()
    make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "upperwear", emb=unit(1))
    make_item(user, "lowerwear", emb=unit(0))
    db.session.add(UserPreferenceVector(user_id=user.id, vector=unit(1)))
    db.session.commit()
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert by_slot(result)["top"].id == b.id
    assert result["metrics"]["cold_start"] is False


def test_candidates_are_capped_at_8_per_slot(app):
    user = make_user()
    for _ in range(10):
        make_item(user, "upperwear")
    make_item(user, "lowerwear")
    m = ai_engine.generate_outfit(user.id, weather(20))["metrics"]
    assert m["candidates_per_slot"]["top"] == 8
    assert m["combinations_scored"] == 8


def test_onboarding_style_breaks_ties(app):
    user = make_user(style="streetwear")
    make_item(user, "upperwear")
    street = make_item(user, "upperwear", tags=["streetwear"])
    make_item(user, "lowerwear")
    assert by_slot(ai_engine.generate_outfit(user.id, weather(20)))["top"].id == street.id


def test_postgres_path_ranks_by_pgvector_distance(app, monkeypatch):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "upperwear", emb=unit(1))
    c = make_item(user, "upperwear", emb=unit(2))
    monkeypatch.setattr(candidates, "_use_pgvector", lambda: True)
    monkeypatch.setattr(candidates, "_pgvector_distances",
                        lambda user_id, ids, pref, k: {c.id: 0.1, a.id: 0.2, b.id: 0.3})
    ranked = candidates.top_k_for_slot(user.id, [a, b, c], unit(0))
    assert [it.id for it in ranked] == [c.id, a.id, b.id]


def test_short_pgvector_result_falls_back_to_exact_ranking(app, monkeypatch, caplog):
    # pgvector < 0.8 has no iterative scan: a filtered HNSW query can return
    # fewer rows than exist (even none). Never hand the engine an empty slot.
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "upperwear", emb=unit(1))
    monkeypatch.setattr(candidates, "_use_pgvector", lambda: True)
    monkeypatch.setattr(candidates, "_pgvector_distances", lambda user_id, ids, pref, k: {})
    ranked = candidates.top_k_for_slot(user.id, [b, a], unit(0))
    assert [it.id for it in ranked] == [a.id, b.id]
    assert "exact ranking" in caplog.text


def test_engine_survives_an_empty_pgvector_result(app, monkeypatch):
    user = make_user()
    make_item(user, "upperwear", emb=unit(0))
    make_item(user, "lowerwear", emb=unit(1))
    monkeypatch.setattr(candidates, "_use_pgvector", lambda: True)
    monkeypatch.setattr(candidates, "_pgvector_distances", lambda user_id, ids, pref, k: {})
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert set(by_slot(result)) == {"top", "bottom"}


def test_color_rule_is_named():
    assert color_harmony_with_rule(["black", "black"]) == (0.92, "monochrome")
    assert color_harmony_with_rule(["brown", "tan"]) == (0.90, "tonal")
    assert color_harmony_with_rule(["red", "purple", "orange"])[1] == "clash"


def test_hueless_pairs_are_not_called_complementary():
    # Known problem #18: black/white and black/gray were in COMPLEMENTARY_PAIRS, so
    # navy + black + white was labelled "complementary". Black, white, gray and
    # charcoal have no hue, so they can't be complements. Only the label changes:
    # the score stays what it was.
    assert color_harmony_with_rule(["navy", "black", "white"]) == (1.0, "neutral-balance")
    assert color_harmony_with_rule(["white", "olive", "black"]) == (1.0, "neutral-balance")
    assert color_harmony_with_rule(["gray", "black", "denim"]) == (1.0, "neutral-balance")


def test_pairs_with_a_real_hue_stay_complementary():
    assert color_harmony_with_rule(["blue", "brown", "white"])[1] == "complementary"
    assert color_harmony_with_rule(["navy", "tan", "black"])[1] == "complementary"


def test_generate_endpoint_returns_score_and_breakdown(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 1.0, "lon": 2.0})
    assert res.status_code == 201
    outfit = res.get_json()["outfit"]
    assert outfit["score"] == outfit["metrics"]["score"]
    assert {i["slot"] for i in outfit["items"]} == {"top", "bottom"}


def _socks(user, **kw):
    item = make_item(user, "footwear", **kw)
    item.subcategory = "socks"
    db.session.commit()
    return item


def test_socks_never_replace_shoes(app):
    # Socks are filed under footwear (CLAUDE.md 10.1), but an outfit with socks
    # and no shoes is not an outfit: with any shoes owned, a shoe is picked,
    # even when the socks would score better on color and taste.
    user = make_user()
    make_item(user, "upperwear", color="navy", emb=unit(0))
    make_item(user, "lowerwear", color="navy", emb=unit(0))
    socks = _socks(user, color="navy", emb=unit(0))
    shoe = make_item(user, "footwear", color="red", emb=unit(5))
    shoe.subcategory = "sneakers"
    db.session.commit()
    for _ in range(3):
        result = ai_engine.generate_outfit(user.id, weather())
        assert by_slot(result)["footwear"].id == shoe.id
        save(user, result)
    assert socks.id not in piece_ids(result)


def test_shoes_win_even_when_only_socks_suit_the_weather(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    _socks(user, lo=0, hi=40)
    shoe = make_item(user, "footwear", lo=30, hi=40)  # outside today's 22 C
    result = ai_engine.generate_outfit(user.id, weather(22))
    assert by_slot(result)["footwear"].id == shoe.id
    assert "footwear" in result["metrics"]["relaxed_slots"]  # said, not silent


def test_socks_are_used_when_no_shoes_are_owned(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    socks = _socks(user)
    result = ai_engine.generate_outfit(user.id, weather())
    assert by_slot(result)["footwear"].id == socks.id
