"""`flask cv-recolor`: re-run today's color step (k-means + CIELAB naming) on
saved cut-outs, so garments tagged before the color fix get current colors.
Dry run by default; only flagged (unconfirmed) garments unless --all."""
import io

from PIL import Image

from app.cv.recolor import colors_from_cutout
from app.models.base import db
from app.models.item import Item
from app.services.s3_service import storage_service
from tests.conftest import make_user

DENIM = (75, 100, 140)


def cutout(rgb=DENIM, size=(120, 160)):
    """A transparent PNG with a solid garment in the middle, like the pipeline's."""
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    img.paste(rgb + (255,), (20, 20, size[0] - 20, size[1] - 20))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def stored_item(user, name, color, needs_review=True, png=None, sub="shorts"):
    item = Item(user_id=user.id, name=name, category="lowerwear", subcategory=sub, color=color,
                secondary_color=color, needs_review=needs_review, raw_image_key=f"raw/{user.id}/{name}.jpg",
                processed_image_key=f"processed/{user.id}/{name}-{color}.png", cv_backend="sam2+openfashionclip")
    db.session.add(item)
    db.session.commit()
    storage_service.upload_file(png or cutout(), item.processed_image_key, content_type="image/png")
    return item


def run(app, *args):
    return app.test_cli_runner().invoke(args=["cv-recolor", *args])


def test_colors_come_from_the_opaque_pixels_only():
    assert colors_from_cutout(cutout()) == ("denim", "denim")


def test_dry_run_lists_changes_and_changes_nothing(app):
    user = make_user()
    item = stored_item(user, "Shorts", "sage")
    result = run(app)
    assert result.exit_code == 0, result.output
    assert "sage -> denim" in result.output and "Dry run" in result.output
    db.session.expire_all()
    assert db.session.get(Item, item.id).color == "sage"


def test_yes_applies_colors_and_keeps_the_review_flag(app):
    user = make_user()
    item = stored_item(user, "Shorts", "sage")
    result = run(app, "--yes")
    assert result.exit_code == 0, result.output
    db.session.expire_all()
    fixed = db.session.get(Item, item.id)
    assert (fixed.color, fixed.secondary_color) == ("denim", "denim")
    assert fixed.needs_review is True  # still the user's to confirm
    assert fixed.name == "Shorts"      # so no color in the name yet


def test_confirmed_garments_are_skipped_unless_all(app):
    user = make_user()
    confirmed = stored_item(user, "Weekend shorts", "sage", needs_review=False)
    run(app, "--yes")
    db.session.expire_all()
    assert db.session.get(Item, confirmed.id).color == "sage"  # maybe the user set it

    run(app, "--yes", "--all")
    db.session.expire_all()
    item = db.session.get(Item, confirmed.id)
    assert item.color == "denim"
    assert item.name == "Weekend shorts"  # typed names are never touched


def test_all_renames_a_confirmed_automatic_name(app):
    user = make_user()
    item = stored_item(user, "Sage shorts", "sage", needs_review=False)
    run(app, "--yes", "--all")
    db.session.expire_all()
    assert db.session.get(Item, item.id).name == "Denim shorts"


def test_email_limits_it_to_one_account(app):
    mine = stored_item(make_user("me@fittr.dev"), "Shorts", "sage")
    theirs = stored_item(make_user("them@fittr.dev"), "Shorts", "sage", png=cutout())
    result = run(app, "--yes", "--email", "ME@fittr.dev")
    assert result.exit_code == 0, result.output
    db.session.expire_all()
    assert db.session.get(Item, mine.id).color == "denim"
    assert db.session.get(Item, theirs.id).color == "sage"


def test_missing_cutout_is_reported_not_fatal(app):
    user = make_user()
    item = stored_item(user, "Shorts", "sage")
    storage_service.delete_file(item.processed_image_key)
    result = run(app, "--yes")
    assert result.exit_code == 0, result.output
    assert "no cut-out" in result.output
