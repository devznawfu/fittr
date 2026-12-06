"""Run the real CV pipeline on photos and time each stage.

    python scripts/cv_benchmark.py photo1.jpg photo2.jpg [--device cpu|cuda] [--out DIR]

Prints the tags each photo gets and per-stage timings (SAM2, colors,
OpenFashionCLIP). With --out, writes each cut-out PNG there so you can look at
it. Uses the weights in CV_MODEL_DIR (download with `flask cv-download`).
"""
import argparse
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import Config  # noqa: E402
from app.cv.color import dominant_colors, nearest_palette_name  # noqa: E402
from app.cv.models import FashionModels  # noqa: E402
from app.cv.segment import (clean_mask, coarse_foreground, cutout_png, load_rgb, mask_is_reliable, masked_pixels,  # noqa: E402
                            on_white, prompt_box)
from app.cv.weather_lookup import weather_suitability_for  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("photos", nargs="+", type=Path)
    parser.add_argument("--device", default=None)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--repeat", type=int, default=3, help="timed runs per photo (after one warm-up)")
    args = parser.parse_args()

    started = time.perf_counter()
    models = FashionModels(Path(Config.CV_MODEL_DIR), device=args.device)
    print(f"Loaded on {models.device} in {time.perf_counter() - started:.1f} s\n")
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)

    totals = {"segment": [], "color": [], "clip": [], "total": []}
    for photo in args.photos:
        raw = photo.read_bytes()
        for run in range(args.repeat + 1):
            t0 = time.perf_counter()
            rgb = load_rgb(raw)
            mask = clean_mask(models.segment(rgb, prompt_box(rgb)))
            reliable = mask_is_reliable(mask)
            if not reliable:
                mask = coarse_foreground(rgb)
            t1 = time.perf_counter()
            dom, sec = dominant_colors(masked_pixels(rgb, mask))
            t2 = time.perf_counter()
            embedding = models.embed(on_white(rgb, mask))
            result = models.classify(embedding)
            t3 = time.perf_counter()
            if run == 0:
                continue  # warm-up (CUDA kernels, caches)
            for key, value in (("segment", t1 - t0), ("color", t2 - t1), ("clip", t3 - t2), ("total", t3 - t0)):
                totals[key].append(value)

        print(f"{photo.name}: {result.category} / {result.subcategory} "
              f"(confidence {result.confidence:.2f}{', NEEDS REVIEW' if result.needs_review else ''})")
        print(f"  colors {nearest_palette_name(dom)} + {nearest_palette_name(sec)}; styles {result.style_tags}; "
              f"mask {mask.mean():.0%} of the photo{'' if reliable else ' (SAM2 unreliable, fallback mask)'}")
        print(f"  weather {weather_suitability_for(result.category, result.subcategory)}")
        if args.out:
            (args.out / f"{photo.stem}.png").write_bytes(cutout_png(rgb, mask))

    print(f"\nMedian per photo on {models.device} ({args.repeat} runs each):")
    for key, values in totals.items():
        print(f"  {key:8s} {statistics.median(values) * 1000:7.0f} ms")


if __name__ == "__main__":
    main()
