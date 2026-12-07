"""Garment cut-out helpers shared by both backends. The SAM2 mask itself comes
from app.cv.models; everything here is plain numpy/Pillow."""
import io
from typing import Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

MAX_SIDE = 1024
BORDER_FRACTION = 0.04
FOREGROUND_DISTANCE = 36.0
MIN_MASK_SHARE = 0.05
MAX_MASK_SHARE = 0.98
EDGE_BAND = 0.02  # outer 2% of the photo
MAX_EDGE_SHARE = 0.6  # a mask covering more of that band than this swallowed the background
BOX_PAD = 0.04
CROP_PAD = 15

Box = Tuple[int, int, int, int]  # x0, y0, x1, y1


def load_rgb(image_bytes: bytes, max_side: int = MAX_SIDE) -> np.ndarray:
    """Decode, apply EXIF rotation (phone photos), downscale; (h, w, 3) uint8."""
    with Image.open(io.BytesIO(image_bytes)) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((max_side, max_side))
        return np.asarray(img, dtype=np.uint8).copy()


def coarse_foreground(rgb: np.ndarray) -> np.ndarray:
    """Pixels far from the median color of the border ring: a cheap estimate
    that works on a plain background (CLAUDE.md section 10, check 3). It is the
    stand-in's mask and SAM2's box prompt."""
    h, w, _ = rgb.shape
    band = max(1, int(round(min(h, w) * BORDER_FRACTION)))
    ring = np.concatenate([
        rgb[:band].reshape(-1, 3), rgb[-band:].reshape(-1, 3),
        rgb[:, :band].reshape(-1, 3), rgb[:, -band:].reshape(-1, 3),
    ]).astype(np.float32)
    background = np.median(ring, axis=0)
    distance = np.sqrt(((rgb.astype(np.float32) - background) ** 2).sum(axis=2))
    return distance > FOREGROUND_DISTANCE


def bounding_box(mask: np.ndarray) -> Optional[Box]:
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def prompt_box(rgb: np.ndarray) -> Box:
    """SAM2's box prompt: the padded box around the coarse foreground, or a
    centred 90% box when the background isn't plain enough to find one."""
    h, w, _ = rgb.shape
    box = bounding_box(coarse_foreground(rgb))
    if box is None or mask_share_of_box(box, w, h) > MAX_MASK_SHARE:
        return int(w * 0.05), int(h * 0.05), int(w * 0.95), int(h * 0.95)
    pad_x, pad_y = int(w * BOX_PAD), int(h * BOX_PAD)
    x0, y0, x1, y1 = box
    return max(0, x0 - pad_x), max(0, y0 - pad_y), min(w, x1 + pad_x), min(h, y1 + pad_y)


def mask_share_of_box(box: Box, w: int, h: int) -> float:
    x0, y0, x1, y1 = box
    return ((x1 - x0) * (y1 - y0)) / float(max(1, w * h))


def edge_share(mask: np.ndarray, fraction: float = EDGE_BAND) -> float:
    """Share of the photo's outer edge band that the mask covers."""
    h, w = mask.shape
    b = max(1, int(round(min(h, w) * fraction)))
    ring = np.concatenate([mask[:b].ravel(), mask[-b:].ravel(), mask[b:-b, :b].ravel(), mask[b:-b, -b:].ravel()])
    return float(ring.mean()) if ring.size else 0.0


def mask_is_reliable(mask: np.ndarray) -> bool:
    """Too small, too big, or running along most of the photo's edge (the
    background was swallowed, e.g. a busy wall or rug) -> not trusted. A garment
    that only runs off one side (a close shot) still counts."""
    if not mask.size:
        return False
    share = float(mask.mean())
    return MIN_MASK_SHARE <= share <= MAX_MASK_SHARE and edge_share(mask) <= MAX_EDGE_SHARE


def _dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    """Square-kernel dilation, separable (rows then columns)."""
    out = mask.copy()
    for s in range(1, radius + 1):
        out[:, s:] |= mask[:, :-s]
        out[:, :-s] |= mask[:, s:]
    rows = out.copy()
    for s in range(1, radius + 1):
        out[s:, :] |= rows[:-s, :]
        out[:-s, :] |= rows[s:, :]
    return out


def _erode(mask: np.ndarray, radius: int) -> np.ndarray:
    return ~_dilate(~mask, radius)


def clean_mask(mask: np.ndarray) -> np.ndarray:
    """Tidy a SAM2 mask, like SAM2's own predictor post-processing: close small
    gaps, fill enclosed holes (light patches, prints, buckles it missed), then
    drop specks. The kernel scales with the image (about 1% of the long side)."""
    mask = np.asarray(mask, dtype=bool)
    h, w = mask.shape
    radius = max(1, int(round(max(h, w) * 0.005)))
    closed = _erode(_dilate(mask, radius), radius)

    filled = closed | _enclosed_holes(closed)
    return _dilate(_erode(filled, radius), radius)  # open: drop specks


def _enclosed_holes(mask: np.ndarray, factor: int = 4) -> np.ndarray:
    """Background the outside can't reach. Pillow's flood fill is pure Python,
    so it runs on a grid `factor` times smaller, where a block is garment only
    if every pixel in it is (so a gap to the outside never gets sealed).
    Holes smaller than a block are already closed by clean_mask's closing."""
    h, w = mask.shape
    ph, pw = -h % factor, -w % factor
    padded = np.pad(mask, ((0, ph), (0, pw)), constant_values=False)
    blocks = padded.reshape(padded.shape[0] // factor, factor, padded.shape[1] // factor, factor).all(axis=(1, 3))

    bh, bw = blocks.shape
    framed = Image.new("L", (bw + 2, bh + 2), 0)
    framed.paste(Image.fromarray(blocks.astype(np.uint8) * 255, mode="L"), (1, 1))
    ImageDraw.floodfill(framed, (0, 0), 128)
    holes = np.asarray(framed, dtype=np.uint8)[1:-1, 1:-1] == 0
    return np.repeat(np.repeat(holes, factor, axis=0), factor, axis=1)[:h, :w]


def masked_pixels(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    return rgb[mask].astype(np.float32)


def cutout_png(rgb: np.ndarray, mask: np.ndarray) -> bytes:
    """Transparent PNG of the masked garment, soft edge, cropped with padding
    (section 7.3: apply the mask, crop, save a transparent PNG)."""
    alpha = Image.fromarray((mask.astype(np.uint8) * 255), mode="L").filter(ImageFilter.GaussianBlur(0.8))
    img = Image.fromarray(rgb, mode="RGB").convert("RGBA")
    img.putalpha(alpha)
    box = bounding_box(mask)
    if box:
        h, w = mask.shape
        x0, y0, x1, y1 = box
        img = img.crop((max(0, x0 - CROP_PAD), max(0, y0 - CROP_PAD), min(w, x1 + CROP_PAD), min(h, y1 + CROP_PAD)))
    out = io.BytesIO()
    img.save(out, format="PNG", optimize=True)
    return out.getvalue()


def on_white(rgb: np.ndarray, mask: np.ndarray) -> Image.Image:
    """The garment over a white background, cropped: what the classifier and
    the embedding see (so the floor or bed behind it doesn't count)."""
    out = np.full_like(rgb, 255)
    out[mask] = rgb[mask]
    img = Image.fromarray(out, mode="RGB")
    box = bounding_box(mask)
    return img.crop(box) if box else img
