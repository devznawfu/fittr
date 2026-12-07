"""Automatic garment names (Phase 6): a garment uploaded without a name is
named from its tags ("Navy jeans"); a typed name is never touched."""
import logging

from app.core.migrations import backfill_placeholder_names
from app.cv.naming import auto_name, is_placeholder_name
from app.models.base import db
from app.models.item import Item
from tests.conftest import make_user
from tests.test_cv_pipeline import FakeModels, run_pipeline, use_models  # noqa: F401 (fixture)

LOG = logging.getLogger("test")


def test_auto_name_reads_like_a_label():
    assert auto_name("navy", "jeans", "lowerwear") == "Navy jeans"
    assert auto_name("white", "T-Shirt", "upperwear") == "White t-shirt"
    assert auto_name(None, None, "footwear") == "Shoes"
    assert auto_name("auto", "", "outerwear") == "Jacket"
    assert auto_name("black", None, "accessories") == "Black accessory"


def test_placeholders():
    for name in ["", "  ", "New Garment", "new garment", "Untitled Garment", "Top", "Shoes", "cap"]:
        assert is_placeholder_name(name), name
    for name in ["Navy jeans", "Dad's old hoodie", "Topshop tee"]:
        assert not is_placeholder_name(name), name


def test_pipeline_names_an_unnamed_upload(app, use_models):
    use_models(FakeModels())
    item, _ = run_pipeline(app, name="New Garment")
    assert item.name == "Navy shorts"


def test_pipeline_names_a_capture_label(app, use_models):
    use_models(FakeModels())
    item, _ = run_pipeline(app, name="Shorts")
    assert item.name == "Navy shorts"


def test_pipeline_keeps_a_typed_name(app, use_models):
    use_models(FakeModels())
    item, _ = run_pipeline(app, name="Beach shorts")
    assert item.name == "Beach shorts"


def _ready_item(user, name, color="navy", sub="jeans", category="lowerwear"):
    item = Item(user_id=user.id, name=name, category=category, subcategory=sub, color=color,
                raw_image_key=f"raw/{user.id}/{name}.png", processed_image_key=f"processed/{user.id}/{name}.png")
    db.session.add(item)
    db.session.commit()
    return item


def test_tag_fix_renames_an_automatic_name(client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    item = _ready_item(user, "Navy jeans")
    res = client.patch(f"/api/items/{item.id}", headers=auth_headers, json={"color": "black"})
    assert res.status_code == 200
    assert res.get_json()["item"]["name"] == "Black jeans"


def test_tag_fix_keeps_a_typed_name(client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    item = _ready_item(user, "Weekend jeans")
    res = client.patch(f"/api/items/{item.id}", headers=auth_headers, json={"color": "black"})
    assert res.get_json()["item"]["name"] == "Weekend jeans"


def test_tag_fix_with_a_new_name_uses_that_name(client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    item = _ready_item(user, "Navy jeans")
    res = client.patch(f"/api/items/{item.id}", headers=auth_headers, json={"color": "black", "name": "Old faithful"})
    assert res.get_json()["item"]["name"] == "Old faithful"


def test_backfill_renames_placeholders_only_and_is_idempotent(app):
    user = make_user("names@fittr.dev")
    placeholder = _ready_item(user, "New Garment")
    label = _ready_item(user, "Shoes", color="white", sub="sneakers", category="footwear")
    typed = _ready_item(user, "Grandpa's jeans")
    processing = Item(user_id=user.id, name="New Garment", category="auto", color="auto",
                      raw_image_key=f"raw/{user.id}/p.png")
    db.session.add(processing)
    db.session.commit()

    with db.engine.begin() as conn:
        assert backfill_placeholder_names(conn, LOG) == 2
    with db.engine.begin() as conn:
        assert backfill_placeholder_names(conn, LOG) == 0

    db.session.expire_all()
    assert db.session.get(Item, placeholder.id).name == "Navy jeans"
    assert db.session.get(Item, label.id).name == "White sneakers"
    assert db.session.get(Item, typed.id).name == "Grandpa's jeans"
    assert db.session.get(Item, processing.id).name == "New Garment"  # not tagged yet
