import json
import logging

from sqlalchemy import inspect, text

from app.core.migrations import migrate_outfit_item_ids
from app.models.base import db
from app.models.outfit import Outfit, OutfitFeedback, OutfitItem
from app.models.preference import UserPreferenceVector
from app.models.user import User
from tests.conftest import make_item, make_outfit, make_user, unit

LOG = logging.getLogger("test")


def _legacy_outfit(conn, outfit_id, user_id, item_ids, status):
    conn.execute(text(
        "INSERT INTO outfits (id, user_id, name, weather_context, status, is_favorite, item_ids, created_at, updated_at) "
        "VALUES (:id, :u, 'Old', '{}', :s, 0, :ids, '2026-11-01 10:00:00.000000', '2026-11-02 10:00:00.000000')"
    ), {"id": outfit_id, "u": user_id, "s": status, "ids": json.dumps(item_ids)})


def test_legacy_item_ids_are_copied_then_dropped(app):
    user = make_user("legacy@fittr.dev")
    top = make_item(user, "upperwear")
    shoes = make_item(user, "footwear")
    foreign = make_item(make_user("other@fittr.dev"), "lowerwear")

    with db.engine.begin() as conn:
        conn.exec_driver_sql("ALTER TABLE outfits ADD COLUMN item_ids JSON")
        _legacy_outfit(conn, "o1", user.id, [top.id, shoes.id, foreign.id, "gone", top.id], "worn")
        _legacy_outfit(conn, "o2", user.id, [top.id], "generated")
        refresh = migrate_outfit_item_ids(conn, LOG)

    assert refresh == [user.id]
    pieces = {(p.outfit_id, p.item_id, p.slot) for p in OutfitItem.query.all()}
    assert pieces == {("o1", top.id, "top"), ("o1", shoes.id, "footwear"), ("o2", top.id, "top")}
    assert [(f.outfit_id, f.action) for f in OutfitFeedback.query.all()] == [("o1", "worn")]
    assert "item_ids" not in {c["name"] for c in inspect(db.engine).get_columns("outfits")}

    with db.engine.begin() as conn:
        assert migrate_outfit_item_ids(conn, LOG) == []


def test_outfit_returns_pieces_in_head_to_toe_order(app):
    user = make_user()
    shoes = make_item(user, "footwear")
    top = make_item(user, "upperwear")
    cap = make_item(user, "accessories")
    outfit = make_outfit(user, [shoes, top, cap])
    lookup = {i.id: i.to_dict() for i in (shoes, top, cap)}
    data = outfit.to_dict(items_lookup=lookup)
    assert data["item_ids"] == [cap.id, top.id, shoes.id]
    assert [i["slot"] for i in data["items"]] == ["accessory", "top", "footwear"]
    assert data["score"] is None


def test_generate_stores_pieces_with_slots(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 1.0, "lon": 2.0})
    assert res.status_code == 201
    outfit = res.get_json()["outfit"]
    assert {i["slot"] for i in outfit["items"]} == {"top", "bottom"}
    assert {p.slot for p in OutfitItem.query.filter_by(outfit_id=outfit["id"])} == {"top", "bottom"}


def test_deleting_an_item_removes_it_from_outfits(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    top = make_item(user, "upperwear")
    bottom = make_item(user, "lowerwear")
    outfit = make_outfit(user, [top, bottom])
    assert client.delete(f"/api/items/{top.id}", headers=auth_headers).status_code == 200
    db.session.expire_all()
    assert db.session.get(Outfit, outfit.id).item_ids == [bottom.id]


def test_account_delete_clears_outfit_tables(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    outfit = make_outfit(user, [make_item(user, "upperwear"), make_item(user, "lowerwear")])
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=user.id, action="accept"))
    db.session.add(UserPreferenceVector(user_id=user.id, vector=unit(0)))
    db.session.commit()
    assert client.delete("/api/users/me", headers=auth_headers).status_code == 200
    assert OutfitItem.query.count() == 0
    assert OutfitFeedback.query.count() == 0
    assert UserPreferenceVector.query.count() == 0
