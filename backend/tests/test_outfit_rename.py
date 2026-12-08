"""PATCH /api/outfits/<id>: the user's own name for an outfit (QA round 1)."""
from app.core.security import create_access_token
from app.models.base import db
from app.models.outfit import Outfit
from tests.conftest import make_item, make_outfit, make_user


def _headers(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.email)}", "Content-Type": "application/json"}


def _outfit(email="rename@fittr.dev"):
    user = make_user(email)
    outfit = make_outfit(user, [make_item(user, "upperwear"), make_item(user, "lowerwear")])
    return user, outfit


def test_rename_sets_trims_and_shows_everywhere(client, app):
    user, outfit = _outfit()
    res = client.patch(f"/api/outfits/{outfit.id}", headers=_headers(user), json={"custom_name": "  Rainy   Monday "})
    assert res.status_code == 200
    assert res.get_json()["outfit"]["custom_name"] == "Rainy Monday"

    history = client.get("/api/outfits/history", headers=_headers(user)).get_json()
    assert history["history"][0]["custom_name"] == "Rainy Monday"
    assert client.get(f"/api/outfits/{outfit.id}", headers=_headers(user)).get_json()["outfit"]["custom_name"] == "Rainy Monday"


def test_blank_name_clears_it(client, app):
    user, outfit = _outfit()
    client.patch(f"/api/outfits/{outfit.id}", headers=_headers(user), json={"custom_name": "Date night"})
    for blank in ("   ", None, ""):
        res = client.patch(f"/api/outfits/{outfit.id}", headers=_headers(user), json={"custom_name": blank})
        assert res.status_code == 200
        assert res.get_json()["outfit"]["custom_name"] is None
    assert db.session.get(Outfit, outfit.id).custom_name is None


def test_name_too_long_is_a_validation_error(client, app):
    user, outfit = _outfit()
    res = client.patch(f"/api/outfits/{outfit.id}", headers=_headers(user), json={"custom_name": "x" * 61})
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "VALIDATION_ERROR"


def test_idor_other_users_outfit_is_404(client, app):
    _owner, outfit = _outfit("owner@fittr.dev")
    intruder = make_user("intruder@fittr.dev")
    res = client.patch(f"/api/outfits/{outfit.id}", headers=_headers(intruder), json={"custom_name": "mine now"})
    assert res.status_code == 404
    assert db.session.get(Outfit, outfit.id).custom_name is None


def test_rename_needs_a_token(client, app):
    _user, outfit = _outfit()
    res = client.patch(f"/api/outfits/{outfit.id}", json={"custom_name": "x"})
    assert res.status_code == 401
