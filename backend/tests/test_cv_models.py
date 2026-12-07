"""The REAL models (SAM2 + OpenFashionCLIP) on real garment photos.

Marked `models`: skipped when the packages or weights aren't installed
(`pip install -r requirements-cv.txt` and `flask cv-download`). Run only these
with `pytest -m models`. The photos are in tests/fixtures/garments/ (public
domain / CC0, see ATTRIBUTION.md)."""
from pathlib import Path

import numpy as np
import pytest

from app.config import Config
from app.cv.backend import missing_reason
from app.cv.segment import clean_mask, load_rgb, mask_is_reliable, on_white, prompt_box

pytestmark = pytest.mark.models

PHOTOS = Path(__file__).parent / "fixtures" / "garments"
_reason = missing_reason(Path(Config.CV_MODEL_DIR))


@pytest.fixture(scope="module")
def models():
    if _reason:
        pytest.skip(f"CV models not available: {_reason}")
    from app.cv.models import FashionModels
    return FashionModels(Path(Config.CV_MODEL_DIR))


@pytest.fixture(scope="module")
def analysed(models):
    """photo name -> (mask, embedding)"""
    out = {}
    for name in ("jeans", "shorts", "sneakers", "boots"):
        rgb = load_rgb((PHOTOS / f"{name}.jpg").read_bytes())
        mask = clean_mask(models.segment(rgb, prompt_box(rgb)))
        out[name] = (mask, models.embed(on_white(rgb, mask)))
    return out


@pytest.mark.parametrize("name, category, subcategory", [
    ("jeans", "lowerwear", None),
    ("sneakers", "footwear", "sneakers"),
    ("boots", "footwear", "boots"),
])
def test_clear_photos_are_classified_confidently(models, analysed, name, category, subcategory):
    result = models.classify(analysed[name][1])
    assert result.category == category
    if subcategory:
        assert result.subcategory == subcategory
    assert not result.needs_review, result


def test_sam2_masks_are_usable(analysed):
    for name, (mask, _) in analysed.items():
        assert mask_is_reliable(mask), name


def test_embeddings_are_unit_length_and_512d(analysed):
    for _, emb in analysed.values():
        assert emb.shape == (512,)
        assert np.linalg.norm(emb) == pytest.approx(1.0, abs=1e-4)


def test_similar_garments_are_closer(analysed):
    """The taste vector relies on this: two pieces of footwear are more alike
    than footwear and trousers."""
    sneakers, boots, jeans = (analysed[n][1] for n in ("sneakers", "boots", "jeans"))
    assert float(sneakers @ boots) > float(sneakers @ jeans)


def test_a_bad_photo_is_flagged_not_trusted(models, analysed):
    """The shorts photo is a close crop with no garment outline: the model must
    not be confident about it, so the item gets the needs-review dot."""
    assert models.classify(analysed["shorts"][1]).needs_review


def _camera_frame(name):
    """The photo as the capture camera sends it: 224 px long side, JPEG q70."""
    import io
    from PIL import Image
    with Image.open(PHOTOS / f"{name}.jpg") as img:
        img = img.convert("RGB")
        img.thumbnail((224, 224))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=70)
    buf.seek(0)
    return Image.open(buf).convert("RGB")


@pytest.mark.parametrize("name, capture_type", [("jeans", "pants"), ("sneakers", "shoes"), ("boots", "shoes")])
def test_capture_check_recognises_the_type(models, name, capture_type):
    from app.cv.capture import decide_match
    result = decide_match(models.capture_probabilities(_camera_frame(name)), capture_type)
    assert result["match"], result


def test_capture_check_rejects_the_wrong_type(models):
    from app.cv.capture import decide_match
    result = decide_match(models.capture_probabilities(_camera_frame("sneakers")), "jacket")
    assert not result["match"] and result["top_label"] == "shoes"


def test_capture_family_keeps_a_guided_choice(models, analysed):
    from app.cv.capture import CAPTURE_TYPES
    result = models.classify(analysed["sneakers"][1], hint="footwear", subcategories=CAPTURE_TYPES["socks"].family)
    assert (result.category, result.subcategory) == ("footwear", "socks")


def test_hint_keeps_the_category(models, analysed):
    result = models.classify(analysed["shorts"][1], hint="lowerwear")
    assert result.category == "lowerwear"
    assert result.subcategory in ("shorts", "pants", "jeans", "skirt")
