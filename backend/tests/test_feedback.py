import pytest

import app.api.items as items_api
import app.api.outfits as outfits_api
from app.models.base import db
from app.models.item import Item
from app.models.outfit import Outfit, OutfitFeedback
from app.models.user import User
from tests.conftest import make_item, make_outfit


@pytest.fixture
def dispatched(monkeypatch):
    calls = []
    monkeypatch.setattr(outfits_api, "dispatch_preference_update", lambda user_id: calls.append(user_id))
    monkeypatch.setattr(items_api, "dispatch_preference_update", lambda user_id: calls.append(user_id))
    return calls


def user_for(email="testuser@fittr.dev"):
    return User.query.filter_by(email=email).one()


def outfit_for(user):
    top = make_item(user, "upperwear")
    bottom = make_item(user, "lowerwear")
    return make_outfit(user, [top, bottom]), top, bottom


def post(client, headers, outfit_id, body):
    return client.post(f"/api/outfits/{outfit_id}/feedback", headers=headers, json=body)


def test_accept_is_logged_and_queues_a_preference_update(client, auth_headers, dispatched):
    user = user_for()
    outfit, _, _ = outfit_for(user)
    res = post(client, auth_headers, outfit.id, {"action": "accept"})
    assert res.status_code == 200
    body = res.get_json()
    assert body["outfit"]["status"] == "accepted"
    assert body["duplicate"] is False
    assert [f.action for f in OutfitFeedback.query.filter_by(outfit_id=outfit.id)] == ["accept"]
    assert dispatched == [user.id]


def test_reject_does_not_touch_the_preference_vector(client, auth_headers, dispatched):
    outfit, _, _ = outfit_for(user_for())
    res = post(client, auth_headers, outfit.id, {"action": "reject"})
    assert res.get_json()["outfit"]["status"] == "rejected"
    assert dispatched == []


@pytest.mark.parametrize("body", [{"status": "accepted"}, {"action": "love"}, {}])
def test_bodies_outside_the_contract_are_rejected(client, auth_headers, dispatched, body):
    outfit, _, _ = outfit_for(user_for())
    res = post(client, auth_headers, outfit.id, body)
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "VALIDATION_ERROR"
    assert OutfitFeedback.query.count() == 0


def test_a_retried_worn_counts_once(client, auth_headers, dispatched):
    user = user_for()
    outfit, top, bottom = outfit_for(user)
    first = post(client, auth_headers, outfit.id, {"action": "worn"})
    second = post(client, auth_headers, outfit.id, {"action": "worn"})
    assert first.status_code == second.status_code == 200
    assert second.get_json()["duplicate"] is True
    db.session.expire_all()
    assert db.session.get(Item, top.id).wear_count == 1
    assert db.session.get(Item, bottom.id).wear_count == 1
    assert OutfitFeedback.query.filter_by(outfit_id=outfit.id, action="worn").count() == 1
    assert dispatched == [user.id]


def test_latest_action_sets_the_status(client, auth_headers, dispatched):
    outfit, _, _ = outfit_for(user_for())
    post(client, auth_headers, outfit.id, {"action": "accept"})
    res = post(client, auth_headers, outfit.id, {"action": "reject"})
    assert res.get_json()["outfit"]["status"] == "rejected"
    assert OutfitFeedback.query.filter_by(outfit_id=outfit.id).count() == 2


def test_another_users_outfit_is_404(client, make_auth_headers, dispatched):
    make_auth_headers("a@fittr.dev")
    b_headers = make_auth_headers("b@fittr.dev")
    outfit, _, _ = outfit_for(user_for("a@fittr.dev"))
    assert post(client, b_headers, outfit.id, {"action": "accept"}).status_code == 404
    assert client.get(f"/api/outfits/{outfit.id}", headers=b_headers).status_code == 404
    assert OutfitFeedback.query.count() == 0
    assert dispatched == []


def test_deleting_an_item_queues_a_preference_update(client, auth_headers, dispatched):
    user = user_for()
    outfit, top, bottom = outfit_for(user)
    assert client.delete(f"/api/items/{top.id}", headers=auth_headers).status_code == 200
    db.session.expire_all()
    assert db.session.get(Outfit, outfit.id).item_ids == [bottom.id]
    assert dispatched == [user.id]
