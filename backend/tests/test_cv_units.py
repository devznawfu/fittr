"""Pure CV pieces: weather lookup, k-means colors, zero-shot label selection."""
import numpy as np
import pytest

from app.cv.color import dominant_colors, nearest_palette_name
from app.cv.weather_lookup import weather_suitability_for


# --- section 7.3 weather lookup (known problem #17) ---------------------------

def test_outerwear_jacket_uses_the_spec_example_range():
    assert weather_suitability_for("outerwear", "jacket") == {"min_temp": 0, "max_temp": 18, "rain_safe": True}


def test_shorts_are_for_heat_and_boots_for_cold():
    shorts = weather_suitability_for("lowerwear", "shorts")
    boots = weather_suitability_for("footwear", "boots")
    assert shorts["min_temp"] >= 20
    assert boots["max_temp"] <= 25 and boots["rain_safe"] is True


def test_sandals_are_not_rain_safe():
    assert weather_suitability_for("footwear", "sandals")["rain_safe"] is False


def test_unknown_subcategory_falls_back_to_the_category_default():
    assert weather_suitability_for("lowerwear", "mystery") == weather_suitability_for("lowerwear", None)


def test_unknown_category_gets_a_wide_range():
    result = weather_suitability_for("spacesuit", None)
    assert result["min_temp"] < 5 and result["max_temp"] > 30


def test_subcategory_match_ignores_case_and_spaces():
    assert weather_suitability_for("footwear", " Boots ") == weather_suitability_for("footwear", "boots")


# --- k-means colors -------------------------------------------------------------

def _two_tone(major, minor, major_share=0.7, n=1000):
    k = int(n * major_share)
    return np.array([major] * k + [minor] * (n - k), dtype=np.float32)


def test_dominant_color_is_the_biggest_cluster():
    pixels = _two_tone((20, 30, 65), (245, 245, 245))
    dominant, secondary = dominant_colors(pixels)
    assert nearest_palette_name(dominant) == "navy"
    assert nearest_palette_name(secondary) == "white"


def test_dominant_colors_are_deterministic():
    rng = np.random.default_rng(0)
    pixels = rng.integers(0, 255, size=(3000, 3)).astype(np.float32)
    assert dominant_colors(pixels) == dominant_colors(pixels)


def test_single_color_garment_has_same_secondary():
    pixels = np.array([(180, 40, 40)] * 200, dtype=np.float32)
    dominant, secondary = dominant_colors(pixels)
    assert nearest_palette_name(dominant) == "red"
    assert nearest_palette_name(secondary) == "red"


def test_no_pixels_gives_gray():
    dominant, secondary = dominant_colors(np.zeros((0, 3), dtype=np.float32))
    assert nearest_palette_name(dominant) == "gray"


# --- zero-shot label selection --------------------------------------------------

from app.cv.classify import LABELS, STYLES, select_label, softmax, top_styles  # noqa: E402


def _probs(weights):
    """Probability vector over LABELS from {subcategory: weight}; rest 0."""
    raw = np.array([weights.get(label.subcategory, 0.0) for label in LABELS], dtype=np.float64)
    return raw / raw.sum()


def test_category_is_the_one_with_most_mass_not_the_top_label():
    # Top single label is "jacket" (0.4), but upperwear has 0.6 in total.
    result = select_label(_probs({"jacket": 0.4, "t-shirt": 0.3, "polo shirt": 0.3}))
    assert result.category == "upperwear"
    assert result.subcategory in ("t-shirt", "polo shirt")
    assert result.confidence == pytest.approx(0.6)
    assert result.needs_review is False


def test_low_confidence_needs_review():
    result = select_label(_probs({"jeans": 0.3, "sneakers": 0.25, "cap": 0.25, "jacket": 0.2}))
    assert result.needs_review is True


def test_hint_restricts_the_subcategory_to_that_category():
    # The model thinks "boots"; the user said lowerwear: never "boots" on lowerwear.
    result = select_label(_probs({"boots": 0.8, "pants": 0.15, "jeans": 0.05}), hint="lowerwear")
    assert result.category == "lowerwear"
    assert result.subcategory == "pants"
    assert result.needs_review is True  # the model disagrees with the hint


def test_auto_hint_is_ignored():
    result = select_label(_probs({"boots": 1.0}), hint="auto")
    assert (result.category, result.subcategory) == ("footwear", "boots")


def test_softmax_sums_to_one_and_keeps_order():
    p = softmax([0.20, 0.25, 0.30])
    assert p.sum() == pytest.approx(1.0)
    assert p[2] > p[1] > p[0]


def test_top_styles_returns_onboarding_ids():
    probs = np.zeros(len(STYLES))
    probs[list(STYLES).index("streetwear")] = 0.7
    probs[list(STYLES).index("vintage")] = 0.2
    assert top_styles(probs) == ["streetwear", "vintage"]


def test_every_label_has_a_weather_range():
    from app.cv.weather_lookup import SUBCATEGORY_RANGES
    missing = [(l.category, l.subcategory) for l in LABELS if (l.category, l.subcategory) not in SUBCATEGORY_RANGES]
    assert missing == []


# --- segmentation helpers ---------------------------------------------------------

from app.cv.segment import coarse_foreground, cutout_png, mask_is_reliable, prompt_box  # noqa: E402


def _flat_lay(w=200, h=160, box=(50, 40, 150, 120)):
    rgb = np.full((h, w, 3), 235, dtype=np.uint8)  # light floor
    x0, y0, x1, y1 = box
    rgb[y0:y1, x0:x1] = (20, 30, 65)  # navy garment
    return rgb


def test_coarse_foreground_finds_the_garment():
    mask = coarse_foreground(_flat_lay())
    assert mask[80, 100] and not mask[5, 5]
    assert mask.mean() == pytest.approx(100 * 80 / (200 * 160), abs=0.01)


def test_prompt_box_pads_the_foreground():
    x0, y0, x1, y1 = prompt_box(_flat_lay())
    assert x0 < 50 and y0 < 40 and x1 > 150 and y1 > 120
    assert x0 >= 0 and y0 >= 0 and x1 <= 200 and y1 <= 160


def test_prompt_box_on_a_blank_photo_is_centred():
    rgb = np.full((100, 100, 3), 128, dtype=np.uint8)
    assert prompt_box(rgb) == (5, 5, 95, 95)


def test_mask_reliability_bounds():
    assert not mask_is_reliable(np.zeros((10, 10), dtype=bool))
    assert not mask_is_reliable(np.ones((10, 10), dtype=bool))
    half = np.zeros((10, 10), dtype=bool)
    half[:5] = True
    assert mask_is_reliable(half)


def test_cutout_is_a_cropped_transparent_png():
    import io
    from PIL import Image
    rgb = _flat_lay()
    png = cutout_png(rgb, coarse_foreground(rgb))
    with Image.open(io.BytesIO(png)) as img:
        assert img.mode == "RGBA"
        assert img.size[0] < 200 and img.size[1] < 160
        assert img.getpixel((0, 0))[3] == 0


# --- mask clean-up (SAM2 masks have texture holes and specks) ----------------------

from app.cv.segment import clean_mask  # noqa: E402


def _garment_mask(h=400, w=400):
    mask = np.zeros((h, w), dtype=bool)
    mask[100:300, 120:280] = True
    return mask


def test_clean_mask_fills_holes_inside_the_garment():
    mask = _garment_mask()
    mask[150:170, 150:170] = False          # a hole (a light patch SAM2 missed)
    rng = np.random.default_rng(1)
    inside = rng.random((200, 160)) < 0.15  # speckled texture noise
    mask[100:300, 120:280] &= ~inside
    cleaned = clean_mask(mask)
    assert cleaned[100:300, 120:280].mean() > 0.99


def test_clean_mask_removes_specks_outside():
    mask = _garment_mask()
    mask[20:23, 20:23] = True               # a 3 px speck on the floor
    cleaned = clean_mask(mask)
    assert not cleaned[20:23, 20:23].any()
    assert cleaned[200, 200]


def test_clean_mask_is_fast_on_a_photo_sized_mask():
    import time
    mask = np.zeros((1024, 768), dtype=bool)
    mask[300:700, 200:500] = True
    mask[400:450, 300:350] = False
    started = time.perf_counter()
    cleaned = clean_mask(mask)
    assert time.perf_counter() - started < 0.25
    assert cleaned[420, 320]


def test_a_gap_open_to_the_outside_is_not_filled():
    # Two trouser legs with background between them that reaches the edge.
    mask = np.zeros((400, 400), dtype=bool)
    mask[50:380, 100:180] = True
    mask[50:380, 220:300] = True
    mask[50:120, 100:300] = True  # waistband joins the legs
    cleaned = clean_mask(mask)
    assert not cleaned[300, 200]


def test_clean_mask_keeps_the_outline():
    mask = _garment_mask()
    cleaned = clean_mask(mask)
    assert abs(int(cleaned.sum()) - int(mask.sum())) / mask.sum() < 0.03


# --- color names: perceptual distance + a neutral gate ------------------------------

@pytest.mark.parametrize("rgb, name", [
    ((97, 93, 99), "gray"),      # the dark gray cap that used to come out "olive"
    ((110, 105, 111), "gray"),
    ((60, 60, 62), "black"),     # charcoal: closer to black than to mid gray
    ((150, 150, 148), "gray"),
    ((240, 240, 242), "white"),
    ((248, 244, 234), "cream"),
    ((95, 115, 80), "olive"),    # a real olive stays olive
    ((20, 30, 65), "navy"),
    ((180, 40, 40), "red"),
    ((75, 100, 140), "denim"),
    ((105, 65, 45), "brown"),
    ((190, 175, 130), "khaki"),
])
def test_palette_names(rgb, name):
    assert nearest_palette_name(rgb) == name


def test_a_near_neutral_is_never_named_a_hue():
    # Low saturation in any direction: only black / gray / white / cream allowed.
    for rgb in [(97, 93, 99), (100, 104, 96), (104, 98, 94), (128, 132, 126), (200, 198, 204)]:
        assert nearest_palette_name(rgb) in ("black", "gray", "white", "cream"), rgb


# --- a cut-out that hugs the photo's edges is not trusted ---------------------------

def test_mask_hugging_the_photo_edges_is_unreliable():
    # Covers 85% of the photo and runs along its whole edge: the background was
    # swallowed (busy wall or floor), not a garment cut out.
    swallowed = np.ones((100, 100), dtype=bool)
    swallowed[30:50, 30:60] = False
    assert swallowed.mean() < 0.98
    assert not mask_is_reliable(swallowed)


def test_a_garment_cut_off_on_one_side_is_still_reliable():
    # Runs off the bottom edge only (close shot of trousers): keep it.
    mask = np.zeros((100, 100), dtype=bool)
    mask[20:, 30:70] = True
    assert mask_is_reliable(mask)
