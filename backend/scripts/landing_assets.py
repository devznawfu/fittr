"""Landing-page images (openspec/changes/landing-desktop).

Runs the demo photos through the real CV pipeline (SAM2 + OpenFashionCLIP)
and saves the cut-outs small, as WebP, for frontend/public/landing/. The
real models or nothing: a stand-in cut-out never goes on the public page.
Needs the model weights (flask --app run cv-download). Uses an in-memory
database, so your dev data is never touched.

    cd backend
    .venv\\Scripts\\python scripts/landing_assets.py --photos demo_photos --out ../frontend/public/landing
"""
import argparse
import io
import os
import sys
from pathlib import Path

from PIL import Image, ImageOps

PIECES = {  # output name: (photo under --photos, capture type)
    "navy-tee": ("top/navy-tee.jpeg", "top"),
    "black-polo": ("top/black-polo.jpeg", "top"),
    "cream-graphic-tee": ("top/cream-graphic-tee.jpeg", "top"),
    "light-jeans": ("pants/light-jeans.jpeg", "pants"),
    "black-jeans": ("pants/black-jeans.jpeg", "pants"),
    "black-canvas": ("shoes/black-canvas.jpeg", "shoes"),  # white-sneakers: white on white, mask has holes
    "green-sneakers": ("shoes/green-sneakers.jpeg", "shoes"),
    "navy-cap": ("cap/navy-cap.jpeg", "cap"),
    "black-cap": ("cap/black-cap.jpeg", "cap"),
}
RAW_PHOTO = ("navy-tee-photo", "top/navy-tee.jpeg")  # scene 1: the photo before its cut-out
CUTOUT_MAX_H = 360
PHOTO_MAX_H = 480
BUDGET_KB = 300


def fit_webp(image_bytes: bytes, max_h: int, quality: int = 80) -> bytes:
    """Shrink to max_h tall (never enlarge), keep transparency, save as WebP."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
        if img.height > max_h:
            img = img.resize((round(img.width * max_h / img.height), max_h), Image.LANCZOS)
        if img.mode == "RGBA":
            img = drop_islands(img)
        out = io.BytesIO()
        img.save(out, "WEBP", quality=quality, method=6)
        return out.getvalue()


def drop_islands(img: Image.Image, keep: float = 0.05, halo: int = 2) -> Image.Image:
    """Clear loose bits of the cut-out (shapes under `keep` of the biggest
    one), e.g. specks of background left beside a cap's brim. A pair (two
    shoes, two socks) stays: both halves are big. Shapes are found on the
    solid pixels, since faint resize halos would join everything into one;
    then anything further than `halo` px from a kept shape is cleared.
    Landing images only; the pipeline keeps every shape (a garment can be two)."""
    import numpy as np

    img = img.convert("RGBA")
    out = np.array(img)
    solid = out[:, :, 3] > 127
    h, w = solid.shape
    labels = np.zeros((h, w), dtype=np.int32)
    sizes = [0]
    for y0, x0 in zip(*np.nonzero(solid)):
        if labels[y0, x0]:
            continue
        sizes.append(0)
        n = len(sizes) - 1
        labels[y0, x0] = n
        stack = [(y0, x0)]
        while stack:
            y, x = stack.pop()
            sizes[n] += 1
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not labels[ny, nx]:
                    labels[ny, nx] = n
                    stack.append((ny, nx))
    sizes = np.array(sizes)
    if sizes.max() == 0:
        return img
    big = sizes >= keep * sizes.max()
    big[0] = False
    kept = big[labels]
    near = kept.copy()  # grow the kept shapes by `halo` px to keep their soft edge
    for _ in range(halo):
        grown = near.copy()
        grown[1:, :] |= near[:-1, :]
        grown[:-1, :] |= near[1:, :]
        grown[:, 1:] |= near[:, :-1]
        grown[:, :-1] |= near[:, 1:]
        near = grown
    out[~near, 3] = 0
    return Image.fromarray(out, "RGBA")


def crop_portrait(image_bytes: bytes, max_h: int, quality: int = 78) -> bytes:
    """Centre-crop to 3:4 (the camera's frame), at most max_h tall, as WebP."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        h = min(max_h, img.height, img.width * 4 // 3)
        img = ImageOps.fit(img, (h * 3 // 4, h), Image.LANCZOS)
        out = io.BytesIO()
        img.save(out, "WEBP", quality=quality, method=6)
        return out.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser(description="Make the landing-page images with the real CV models.")
    parser.add_argument("--photos", default="demo_photos", help="folder with top/, pants/, shoes/, cap/")
    parser.add_argument("--out", default="../frontend/public/landing")
    args = parser.parse_args()
    if os.getenv("FLASK_ENV") == "production":
        sys.exit("Run this on a dev machine, not on the server.")

    os.environ["CV_BACKEND"] = "models"      # fail instead of falling back to the stand-in
    os.environ["DATABASE_URL"] = "sqlite://"  # in memory: never touch the dev database
    backend_dir = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(backend_dir))
    from dotenv import load_dotenv
    load_dotenv(backend_dir / ".env")  # does not override the two settings above

    from app import create_app
    from app.cv import backend as cv_backend
    from app.cv.capture import CAPTURE_TYPES
    from app.tasks.cv_pipeline import analyse_with_models

    app = create_app()
    photos, out = Path(args.photos), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    total = 0
    with app.app_context():
        models = cv_backend.get_models(app.config)  # raises if the models can't run
        for name, (rel, capture_type) in PIECES.items():
            raw = (photos / rel).read_bytes()
            result = analyse_with_models(models, raw, CAPTURE_TYPES[capture_type].category,
                                         lambda *_: None, capture_type)
            if result.needs_review:  # the pipeline itself doubts this one: keep it off the public page
                sys.exit(f"{name}: the models flagged this cut-out for review; pick another photo.")
            data = fit_webp(result.processed_png, CUTOUT_MAX_H)
            (out / f"{name}.webp").write_bytes(data)
            total += len(data)
            c = result.classification
            print(f"{name}: {result.color} {c.subcategory} ({c.category}), styles {c.style_tags}, "
                  f"review={result.needs_review}, {len(data) // 1024} KB")
    data = crop_portrait((photos / RAW_PHOTO[1]).read_bytes(), PHOTO_MAX_H)
    (out / f"{RAW_PHOTO[0]}.webp").write_bytes(data)
    total += len(data)
    print(f"{RAW_PHOTO[0]}: {len(data) // 1024} KB")
    print(f"total: {total // 1024} KB (budget {BUDGET_KB} KB)")
    if total > BUDGET_KB * 1024:
        sys.exit("Over budget: lower the quality or the sizes.")


if __name__ == "__main__":
    main()
