"""Guided capture's pure rules (CLAUDE.md section 10.1): the capture-type table,
the check-6 match rule and the subcategory family restriction."""
import numpy as np
import pytest

from app.cv.capture import CAPTURE_TYPES, MATCH_THRESHOLD, decide_match
from app.cv.classify import LABELS, select_label
from app.cv.weather_lookup import SUBCATEGORY_RANGES


def _probs(weights):
    probs = np.zeros(len(LABELS))
    for i, label in enumerate(LABELS):
        probs[i] = weights.get(label.subcategory, 0.0)
    return probs


def test_the_eight_section_10_1_types():
    assert list(CAPTURE_TYPES) == ["top", "jacket", "pants", "shorts", "skirt", "shoes", "socks", "cap"]
    assert CAPTURE_TYPES["top"].category == "upperwear"
    assert CAPTURE_TYPES["jacket"].category == "outerwear"
    assert CAPTURE_TYPES["shoes"].prompt == "a side view photo of a shoe"
    assert CAPTURE_TYPES["cap"].subcategory == "cap"


def test_every_family_member_is_a_real_label_of_that_category():
    known = {(label.category, label.subcategory) for label in LABELS}
    for ctype in CAPTURE_TYPES.values():
        assert ctype.family, ctype.key
        for sub in ctype.family:
            assert (ctype.category, sub) in known
            assert (ctype.category, sub) in SUBCATEGORY_RANGES  # the weather lookup knows it


def test_match_needs_top1_and_the_threshold():
    keys = list(CAPTURE_TYPES)
    probs = np.zeros(len(keys))
    probs[keys.index("jacket")] = 0.7
    probs[keys.index("top")] = 0.3
    assert decide_match(probs, "jacket") == {"type": "jacket", "match": True, "confidence": 0.7, "top_label": "jacket"}

    wrong = decide_match(probs, "top")
    assert wrong["match"] is False and wrong["top_label"] == "jacket" and wrong["confidence"] == pytest.approx(0.3)


def test_top1_below_threshold_is_not_a_match():
    keys = list(CAPTURE_TYPES)
    probs = np.full(len(keys), (1 - 0.5) / (len(keys) - 1))
    probs[keys.index("pants")] = 0.5
    assert MATCH_THRESHOLD == 0.55
    result = decide_match(probs, "pants")
    assert result["top_label"] == "pants" and result["match"] is False


def test_family_restricts_the_subcategory():
    # Model says sneakers, the user captured socks: socks, never sneakers.
    probs = _probs({"sneakers": 0.85, "socks": 0.05, "boots": 0.1})
    result = select_label(probs, hint="footwear", subcategories=CAPTURE_TYPES["socks"].family)
    assert (result.category, result.subcategory) == ("footwear", "socks")


def test_family_still_lets_the_model_refine():
    probs = _probs({"hoodie": 0.7, "t-shirt": 0.2, "jacket": 0.1})
    result = select_label(probs, hint="upperwear", subcategories=CAPTURE_TYPES["top"].family)
    assert result.subcategory == "hoodie"
    assert result.confidence == pytest.approx(0.9)


def test_family_outside_the_category_is_ignored():
    probs = _probs({"boots": 0.9, "pants": 0.1})
    result = select_label(probs, hint="lowerwear", subcategories=("boots",))
    assert result.subcategory == "pants"
