from app.cv.backend import HEURISTIC, MODELS
from app.models.base import db
from app.models.item import Item
from app.models.outfit import Outfit
from tests.conftest import make_item, make_outfit, make_user, unit


def test_wipe_is_a_dry_run_without_yes(app):
    user = make_user()
    make_item(user, "upperwear", emb=unit(0))
    result = app.test_cli_runner().invoke(args=["cv-wipe-items"])
    assert "1 stand-in garment" in result.output and "Dry run" in result.output
    assert Item.query.count() == 1


def test_wipe_deletes_only_stand_in_items_and_empty_outfits(app):
    user = make_user()
    old = make_item(user, "upperwear", emb=unit(0))  # pre-Phase-4 row: no backend
    stand_in = make_item(user, "lowerwear", emb=unit(1), cv_backend=HEURISTIC)
    real = make_item(user, "footwear", emb=unit(2), cv_backend=MODELS)
    gone = make_outfit(user, [old, stand_in])
    kept = make_outfit(user, [stand_in, real])
    gone_id, kept_id, real_id = gone.id, kept.id, real.id

    result = app.test_cli_runner().invoke(args=["cv-wipe-items", "--yes"])
    assert result.exit_code == 0, result.output
    db.session.expire_all()
    assert [it.id for it in Item.query.all()] == [real_id]
    assert db.session.get(Outfit, gone_id) is None
    assert [p.item_id for p in db.session.get(Outfit, kept_id).pieces] == [real_id]


def test_cv_status_command(app):
    result = app.test_cli_runner().invoke(args=["cv-status"])
    assert '"active": "heuristic"' in result.output
