from sqlalchemy import create_engine, inspect, text

from app import _add_missing_columns
from app.models.base import db

CEBU = {"name": "Cebu City", "country": "Philippines", "admin1": "Central Visayas",
        "latitude": 10.31672, "longitude": 123.89071}


def test_save_and_clear_home_location(client, auth_headers):
    res = client.patch("/api/users/me", headers=auth_headers, json={"home_location": CEBU})
    assert res.status_code == 200
    assert res.get_json()["user"]["home_location"]["name"] == "Cebu City"

    # Updating another field leaves the saved city alone.
    res = client.patch("/api/users/me", headers=auth_headers, json={"name": "Alex"})
    assert res.get_json()["user"]["home_location"]["name"] == "Cebu City"

    # Explicit null clears it.
    res = client.patch("/api/users/me", headers=auth_headers, json={"home_location": None})
    assert res.get_json()["user"]["home_location"] is None


def test_home_location_is_validated(client, auth_headers):
    bad = dict(CEBU, latitude=123.0)
    res = client.patch("/api/users/me", headers=auth_headers, json={"home_location": bad})
    assert res.status_code == 400


def test_missing_nullable_columns_are_added(app, tmp_path):
    """An old database without users.home_location gets the column on startup."""
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY, email VARCHAR(255) NOT NULL)"))
        _add_missing_columns(conn, app.logger)
    cols = {c["name"] for c in inspect(engine).get_columns("users")}
    assert "home_location" in cols            # nullable: added
    assert "onboarding_completed" not in cols  # NOT NULL: skipped, needs a real migration


def test_deleting_the_account_removes_every_row_and_photo(client, auth_headers, make_auth_headers):
    import io
    from PIL import Image
    from app.models.capsule import Capsule
    from app.models.item import Item
    from app.models.job import AsyncJob
    from app.models.outfit import Outfit, OutfitItem
    from app.services.s3_service import storage_service
    from app.models.user import User
    from tests.conftest import make_item, make_outfit, make_user

    def png():
        buf = io.BytesIO()
        Image.new("RGB", (200, 200), (200, 50, 50)).save(buf, format="PNG")
        buf.seek(0)
        return buf

    me = User.query.filter_by(email="testuser@fittr.dev").one()
    other = make_user("keep@fittr.dev")
    kept = make_item(other, "upperwear")
    h = {"Authorization": auth_headers["Authorization"]}
    assert client.post("/api/items", headers=h, data={"file": (png(), "a.png", "image/png"),
                       "category": "upperwear"}, content_type="multipart/form-data").status_code == 202
    raw_key = Item.query.filter_by(user_id=me.id).first().raw_image_key
    make_outfit(me, [make_item(me, "upperwear"), make_item(me, "lowerwear")])
    db.session.add(Capsule(user_id=me.id, name="Trip", days=3, occasion="casual", item_ids=[], schedule=[], manifest=[], metrics={}))
    db.session.commit()
    assert (storage_service.local_dir / raw_key).exists()

    assert client.delete("/api/users/me", headers=h).status_code == 200

    for model in (Item, AsyncJob, Outfit, Capsule):
        assert model.query.filter_by(user_id=me.id).count() == 0, model.__name__
    assert OutfitItem.query.count() == 0
    assert not (storage_service.local_dir / raw_key).exists()
    assert not (storage_service.local_dir / "raw" / me.id).exists()
    assert db.session.get(Item, kept.id) is not None  # someone else's closet is untouched
