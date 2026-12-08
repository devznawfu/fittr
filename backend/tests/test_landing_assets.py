"""Landing images (openspec/changes/landing-desktop): the resize helpers."""
import importlib.util
import io
from pathlib import Path

from PIL import Image

_spec = importlib.util.spec_from_file_location(
    "landing_assets", Path(__file__).resolve().parents[1] / "scripts" / "landing_assets.py")
landing_assets = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(landing_assets)


def _image(w, h, mode="RGBA"):
    buf = io.BytesIO()
    Image.new(mode, (w, h), (10, 20, 30, 128) if mode == "RGBA" else (10, 20, 30)).save(buf, "PNG")  # half see-through, like a cut-out edge
    return buf.getvalue()


def test_fit_webp_shrinks_to_the_max_height_and_keeps_transparency():
    img = Image.open(io.BytesIO(landing_assets.fit_webp(_image(400, 800), max_h=360)))
    assert img.format == "WEBP"
    assert img.size == (180, 360)
    assert img.mode == "RGBA"


def test_fit_webp_never_enlarges():
    img = Image.open(io.BytesIO(landing_assets.fit_webp(_image(100, 200), max_h=360)))
    assert img.size == (100, 200)


def test_crop_portrait_centres_a_3_by_4_frame():
    img = Image.open(io.BytesIO(landing_assets.crop_portrait(_image(1000, 1000, "RGB"), max_h=480)))
    assert img.format == "WEBP"
    assert img.size == (360, 480)


def test_crop_portrait_never_enlarges():
    img = Image.open(io.BytesIO(landing_assets.crop_portrait(_image(300, 200, "RGB"), max_h=480)))
    assert img.size == (150, 200)


def test_drop_islands_removes_specks_but_keeps_a_pair():
    drop_islands = landing_assets.drop_islands

    img = Image.new("RGBA", (100, 60), (0, 0, 0, 0))
    for box in [(5, 5, 45, 45), (55, 5, 95, 45)]:  # a pair: two big shapes, both stay
        img.paste((10, 20, 30, 255), box)
    img.paste((10, 20, 30, 255), (48, 52, 51, 55))  # a 3x3 speck goes
    out = drop_islands(img)
    assert out.getpixel((20, 20))[3] == 255 and out.getpixel((70, 20))[3] == 255
    assert out.getpixel((49, 53))[3] == 0


def test_drop_islands_sees_through_faint_halos():
    drop_islands = landing_assets.drop_islands

    img = Image.new("RGBA", (100, 60), (0, 0, 0, 0))
    img.paste((10, 20, 30, 255), (5, 5, 45, 45))
    img.paste((10, 20, 30, 40), (45, 20, 80, 22))   # a faint resize halo...
    img.paste((10, 20, 30, 255), (80, 18, 84, 24))  # ...joining a speck to the shape
    out = drop_islands(img)
    assert out.getpixel((20, 20))[3] == 255
    assert out.getpixel((82, 20))[3] == 0 and out.getpixel((70, 21))[3] == 0
