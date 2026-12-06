"""CLAUDE.md section 7.3: dominant colors by k-means on the garment's own
(masked) pixels, then the nearest name in the fashion palette (a lookup)."""
from typing import Tuple

import numpy as np

RGB = Tuple[int, int, int]

# Names match the color-theory rules in app/services/ai_engine.py.
PALETTE_MAP = {
    "black": (25, 25, 25),
    "white": (245, 245, 245),
    "gray": (128, 128, 128),
    "navy": (20, 30, 65),
    "beige": (225, 215, 195),
    "terracotta": (226, 125, 96),
    "sage": (133, 163, 137),
    "olive": (95, 115, 80),
    "brown": (105, 65, 45),
    "blue": (50, 100, 180),
    "red": (180, 40, 40),
    "cream": (249, 246, 240),
    "rust": (180, 75, 45),
    "burgundy": (110, 25, 40),
    "mustard": (220, 170, 50),
    "khaki": (190, 175, 130),
    "denim": (75, 100, 140),
}

K = 3
MAX_SAMPLES = 4000
ITERATIONS = 12
SEED = 7
GRAY: RGB = (128, 128, 128)


def nearest_palette_name(rgb: RGB) -> str:
    return min(PALETTE_MAP, key=lambda name: sum((a - b) ** 2 for a, b in zip(rgb, PALETTE_MAP[name])))


def dominant_colors(pixels: np.ndarray) -> Tuple[RGB, RGB]:
    """(dominant, secondary) RGB from an (n, 3) array of garment pixels: the
    centres of the biggest and second-biggest k-means clusters. Deterministic
    (fixed seed). A one-color garment returns the same color twice."""
    pixels = np.asarray(pixels, dtype=np.float32).reshape(-1, 3)
    if len(pixels) == 0:
        return GRAY, GRAY
    rng = np.random.default_rng(SEED)
    if len(pixels) > MAX_SAMPLES:
        pixels = pixels[rng.choice(len(pixels), MAX_SAMPLES, replace=False)]

    unique = np.unique(pixels, axis=0)
    k = min(K, len(unique))
    centres = unique[rng.choice(len(unique), k, replace=False)].copy()
    labels = np.zeros(len(pixels), dtype=np.int64)
    for _ in range(ITERATIONS):
        distances = ((pixels[:, None, :] - centres[None, :, :]) ** 2).sum(axis=2)
        labels = distances.argmin(axis=1)
        for c in range(k):
            members = pixels[labels == c]
            if len(members):
                centres[c] = members.mean(axis=0)

    counts = np.bincount(labels, minlength=k)
    order = [c for c in np.argsort(-counts) if counts[c] > 0]
    as_rgb = lambda c: tuple(int(round(v)) for v in centres[c])  # noqa: E731
    dominant = as_rgb(order[0])
    secondary = as_rgb(order[1]) if len(order) > 1 else dominant
    return dominant, secondary
