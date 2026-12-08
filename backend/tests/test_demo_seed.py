"""`flask demo-seed`: fills one signed-in account through the real API
(upload -> CV pipeline -> engine -> feedback). The suite runs on the stand-in,
so these tests pass --allow-standin unless they test the refusal."""
import io
import shutil
from pathlib import Path

import pytest
from PIL import Image, ImageDraw

from app.models.base import db
from app.models.item import Item
from app.models.job import AsyncJob
from app.models.outfit import Outfit, OutfitFeedback
from tests.conftest import CEBU_LOCATION, FakeHTTPResponse, make_item, make_outfit, make_user

FIXTURES = Path(__file__).parent / "fixtures" / "garments"


def _shirt_jpeg() -> bytes:
    """A navy T-shape on white (the fixtures have no top)."""
    img = Image.new("RGB", (400, 400), "white")
    ImageDraw.Draw(img).polygon(
        [(110, 90), (290, 90), (360, 150), (320, 190), (290, 170), (290, 330), (110, 330), (110, 170),
         (80, 190), (40, 150)], fill=(30, 40, 90))
    buf = io.BytesIO()
    img.save(buf, "JPEG")
    return buf.getvalue()


@pytest.fixture
def photos(tmp_path):
    """A demo folder: one subfolder per capture type (CLAUDE.md 10.1)."""
    root = tmp_path / "demo_photos"
    for folder, name in [("pants", "jeans.jpg"), ("shorts", "shorts.jpg"), ("shoes", "sneakers.jpg"),
                         ("shoes", "boots.jpg")]:
        (root / folder).mkdir(parents=True, exist_ok=True)
        shutil.copy(FIXTURES / name, root / folder / name)
    (root / "top").mkdir()
    (root / "top" / "shirt.jpg").write_bytes(_shirt_jpeg())
    return root


def seeded_user(email="demo@fittr.dev", home=True):
    user = make_user(email)
    if home:
        user.home_location = dict(CEBU_LOCATION)
        db.session.commit()
    return user


def run(app, *args, input=None):
    return app.test_cli_runner().invoke(args=["demo-seed", *args], input=input)


def test_unknown_account_says_sign_in_first(app, photos):
    result = run(app, "--email", "nobody@fittr.dev", "--photos", str(photos), "--allow-standin")
    assert result.exit_code != 0
    assert "Sign in once with Google" in result.output


def test_refuses_the_stand_in_without_the_flag(app, photos):
    seeded_user()
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos))
    assert result.exit_code != 0
    assert "stand-in" in result.output and "--allow-standin" in result.output
    assert Item.query.count() == 0


def test_seeds_garments_and_a_real_history(app, photos):
    user = seeded_user()
    result = run(app, "--email", "DEMO@fittr.dev ", "--photos", str(photos), "--allow-standin")
    assert result.exit_code == 0, result.output

    items = Item.query.filter_by(user_id=user.id).all()
    assert len(items) == 5
    # The folder fixes the category (pants, shorts -> lowerwear; shoes x2 ->
    # footwear; top -> upperwear), and each piece is named from its tags once
    # tagged, never left as the folder's label (Phase 6).
    assert sorted(it.category for it in items) == ["footwear", "footwear", "lowerwear", "lowerwear", "upperwear"]
    assert not any(it.name in ("Pants", "Shorts", "Shoes", "Top", "New Garment") for it in items)
    assert all(it.processed_image_key and it.embedding for it in items)
    assert all(j.status == "completed" for j in AsyncJob.query.filter_by(user_id=user.id))

    outfits = Outfit.query.filter_by(user_id=user.id).all()
    assert len(outfits) == 6
    actions = sorted(f.action for f in OutfitFeedback.query.filter_by(user_id=user.id))
    assert actions == ["accept", "accept", "reject", "worn", "worn"]
    assert sum(o.is_favorite for o in outfits) == 1
    assert any(it.wear_count for it in items)
    assert "5 garments" in result.output and "6 outfits" in result.output


def test_waits_out_the_rate_limit_instead_of_failing(app, photos, monkeypatch):
    """The per-user limit (RATELIMIT_DEFAULT) applies to the seed too: on a
    429 it waits and retries, like a polite client, instead of stopping."""
    import app.demo_seed as demo_seed
    monkeypatch.setattr(demo_seed, "RETRY_SECONDS", 0.2)
    app.config.update(RATELIMIT_IN_TESTS=True, RATELIMIT_DEFAULT="3/second")  # the 5 uploads in a row trip it
    user = seeded_user()
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin")
    assert result.exit_code == 0, result.output
    assert "rate limit" in result.output
    assert len(Outfit.query.filter_by(user_id=user.id).all()) == 6


def test_refuses_to_seed_on_top_of_an_existing_closet(app, photos):
    user = seeded_user()
    make_item(user, "upperwear")
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin")
    assert result.exit_code != 0
    assert "--reset" in result.output
    assert Item.query.filter_by(user_id=user.id).count() == 1


def test_reset_clears_only_that_account(app, photos):
    user = seeded_user()
    other = make_user("someone@fittr.dev")
    make_outfit(user, [make_item(user, "upperwear"), make_item(user, "lowerwear")])
    kept_outfit = make_outfit(other, [make_item(other, "upperwear"), make_item(other, "lowerwear")])
    other_id, kept_id = other.id, kept_outfit.id

    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin", "--reset",
                 input="y\n")
    assert result.exit_code == 0, result.output
    assert "permanently deletes 2 garment(s)" in result.output
    db.session.expire_all()
    assert Item.query.filter_by(user_id=user.id).count() == 5
    assert Item.query.filter_by(user_id=other_id).count() == 2
    assert db.session.get(Outfit, kept_id) is not None


def test_reset_asks_first_and_no_deletes_nothing(app, photos):
    user = seeded_user()
    make_item(user, "upperwear")
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin", "--reset",
                 input="n\n")
    assert result.exit_code != 0
    assert Item.query.filter_by(user_id=user.id).count() == 1


def test_reset_with_yes_does_not_ask(app, photos):
    user = seeded_user()
    make_item(user, "upperwear")
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin", "--reset", "--yes")
    assert result.exit_code == 0, result.output
    assert "Continue?" not in result.output
    assert Item.query.filter_by(user_id=user.id).count() == 5


def test_needs_a_city(app, photos):
    seeded_user(home=False)
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin")
    assert result.exit_code != 0
    assert "--city" in result.output
    assert Item.query.count() == 0


def test_city_option_geocodes_and_saves_it(app, photos, weather_stub):
    user = seeded_user(home=False)
    weather_stub.geocode = FakeHTTPResponse(200, {"results": [{
        "name": "Cebu City", "country": "Philippines", "admin1": "Central Visayas",
        "latitude": 10.31672, "longitude": 123.89071}]})
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin",
                 "--city", "Cebu City")
    assert result.exit_code == 0, result.output
    db.session.refresh(user)
    assert user.home_location["name"] == "Cebu City"


def test_unknown_city_is_an_error(app, photos):
    seeded_user(home=False)  # the default stub finds no city
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin",
                 "--city", "Atlantis")
    assert result.exit_code != 0
    assert "Atlantis" in result.output


def test_unknown_subfolder_is_an_error(app, photos):
    seeded_user()
    (photos / "hats").mkdir()
    shutil.copy(FIXTURES / "jeans.jpg", photos / "hats" / "x.jpg")
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(photos), "--allow-standin")
    assert result.exit_code != 0
    assert "hats" in result.output and "cap" in result.output
    assert Item.query.count() == 0


def test_empty_folder_is_an_error(app, tmp_path):
    seeded_user()
    result = run(app, "--email", "demo@fittr.dev", "--photos", str(tmp_path), "--allow-standin")
    assert result.exit_code != 0
    assert "No photos" in result.output
