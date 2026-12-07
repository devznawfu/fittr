"""Upload with guided-capture fields (CLAUDE.md section 6, POST /api/items):
capture_type becomes the category hint and limits the subcategory to that
type's family; any failed check, or no checks (gallery fallback), sets
needs_review."""
import io
import json

import numpy as np
import pytest
from PIL import Image

from app.cv import backend as cv_backend
from app.cv.classify import Classification
from app.models.base import db
from app.models.item import Item


class FakeModels:
    """The model 'sees' `sub` in `category` with `confidence`."""
    device = "fake"

    def __init__(self, category="footwear", sub="sneakers", confidence=0.9):
        self.category, self.sub, self.confidence = category, sub, confidence
        self.seen = []

    def segment(self, rgb, box):
        x0, y0, x1, y1 = box
        mask = np.zeros(rgb.shape[:2], dtype=bool)
        mask[y0:y1, x0:x1] = True
        return mask

    def embed(self, image):
        vec = np.zeros(512, dtype=np.float32)
        vec[3] = 1.0
        return vec

    def classify(self, embedding, hint=None, subcategories=None):
        self.seen.append((hint, tuple(subcategories) if subcategories else None))
        sub = self.sub
        if subcategories and sub not in subcategories:
            sub = subcategories[0]
        return Classification(hint or self.category, sub, self.confidence, ["casual"])


@pytest.fixture
def use_models(app):
    def _use(models):
        app.config["CV_BACKEND"] = "auto"
        cv_backend._reset_for_tests(models=models, error=None, loaded=True)
    yield _use
    cv_backend._reset_for_tests()


ALL_PASSED = {"light": True, "steady": True, "background": True, "in_frame": True, "fills": True, "type": True}


def photo():
    img = Image.new("RGB", (400, 400), (235, 235, 230))
    img.paste((30, 30, 30), (100, 120, 300, 280))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def upload(client, headers, **fields):
    data = {"file": (io.BytesIO(photo()), "capture.jpg")}
    for key, value in fields.items():
        data[key] = json.dumps(value) if isinstance(value, dict) else value
    return client.post("/api/items", data=data, content_type="multipart/form-data",
                       headers={"Authorization": headers["Authorization"]})


def item_of(res):
    assert res.status_code == 202, res.get_json()
    db.session.expire_all()
    return db.session.get(Item, res.get_json()["item_id"])


def test_guided_capture_all_passed(client, auth_headers, use_models):
    models = FakeModels(category="footwear", sub="sneakers")
    use_models(models)
    item = item_of(upload(client, auth_headers, capture_type="shoes", capture_checks=ALL_PASSED))
    assert item.capture_type == "shoes"
    assert (item.category, item.subcategory) == ("footwear", "sneakers")
    assert item.name == f"{item.color.capitalize()} sneakers"  # named from its tags (Phase 6)
    assert item.needs_review is False
    assert models.seen[-1] == ("footwear", ("sneakers", "boots", "sandals", "dress shoes"))
    assert item.to_dict()["capture_type"] == "shoes"


def test_the_family_keeps_the_users_choice(client, auth_headers, use_models):
    use_models(FakeModels(category="footwear", sub="sneakers"))
    item = item_of(upload(client, auth_headers, capture_type="socks", capture_checks=ALL_PASSED))
    assert (item.category, item.subcategory) == ("footwear", "socks")


def test_a_failed_check_needs_review(client, auth_headers, use_models):
    use_models(FakeModels())
    checks = dict(ALL_PASSED, fills=False)
    item = item_of(upload(client, auth_headers, capture_type="shoes", capture_checks=checks))
    assert item.needs_review is True


def test_type_not_checked_is_not_a_failure(client, auth_headers, use_models):
    use_models(FakeModels())
    checks = dict(ALL_PASSED, type=None)
    item = item_of(upload(client, auth_headers, capture_type="shoes", capture_checks=checks))
    assert item.needs_review is False


def test_gallery_fallback_without_checks_needs_review(client, auth_headers, use_models):
    use_models(FakeModels())
    item = item_of(upload(client, auth_headers, capture_type="shoes"))
    assert item.needs_review is True
    assert item.category == "footwear"


def test_the_user_name_wins_over_the_type_label(client, auth_headers, use_models):
    use_models(FakeModels())
    item = item_of(upload(client, auth_headers, capture_type="shoes", capture_checks=ALL_PASSED, name="Old runners"))
    assert item.name == "Old runners"


def test_capture_type_wins_over_a_category_field(client, auth_headers, use_models):
    use_models(FakeModels())
    item = item_of(upload(client, auth_headers, capture_type="cap", capture_checks=ALL_PASSED, category="lowerwear"))
    assert (item.category, item.subcategory) == ("accessories", "cap")


def test_stand_in_uses_the_section_10_1_default_subcategory(client, auth_headers):
    # TestConfig: CV_BACKEND=heuristic
    item = item_of(upload(client, auth_headers, capture_type="socks", capture_checks=ALL_PASSED))
    assert (item.category, item.subcategory) == ("footwear", "socks")
    assert item.needs_review is True  # the stand-in always asks for review


@pytest.mark.parametrize("fields", [
    {"capture_type": "dress"},
    {"capture_type": "top", "capture_checks": "{not json"},
    {"capture_type": "top", "capture_checks": {"light": "yes"}},
    {"capture_type": "top", "capture_checks": {"sharpness": True}},
])
def test_bad_capture_fields_are_400(client, auth_headers, fields):
    res = upload(client, auth_headers, **fields)
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "VALIDATION_ERROR"
    assert Item.query.count() == 0


def test_plain_upload_is_unchanged(client, auth_headers, use_models):
    use_models(FakeModels(category="lowerwear", sub="jeans"))
    item = item_of(upload(client, auth_headers))
    assert item.capture_type is None
    assert (item.category, item.subcategory) == ("lowerwear", "jeans")
    assert item.needs_review is False
