# Landing page for a full window: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The landing page fills a desktop window (layout A: zine cover left, an animated walkthrough in a phone right) and still works as one column on phones.

**Architecture:** A pure timeline module (`lib/walkthrough.js`) says which of four scenes is on at time *t*; a `useWalkthrough` hook runs the clock (pauses off screen, on a hidden tab, or when the user pauses); four small scene components render one scene from its progress `p` (0..1) using the app's own outline, seal and receipt styles; the landing page lays out the cover and the phone. The clothes are real SAM2 cut-outs of the demo photos, made once by a backend script and committed as small WebP files.

**Tech Stack:** Next.js 15 (pages router), React, Tailwind, plain CSS in `globals.css`; Python 3.13 + Pillow for the image script; `node --test` and `pytest`.

**Spec:** `openspec/changes/landing-desktop/design.md` (and `proposal.md`).

## Global Constraints

- Thrift Zine (CLAUDE.md 3): paper `#EEE6D3`, card `#FFFDF7`, ink `#1C1A17`, tomato fills `#D9432B`, white-text buttons `#C23A24`, small tomato text `#A8321E`, mustard `#E8B53A`, guide green `#8FE3A1` (camera only).
- Square corners, 2px ink borders, hard offset shadows only (no blur); tilt at most 3 degrees, scaled by `var(--zine-tilt)` so calm mode straightens it.
- Each motion <= 900 ms and explains something; `prefers-reduced-motion` or calm mode: no playback, a still strip instead.
- The walkthrough makes no sound. (The app-wide hover / press sounds still apply to the page's buttons, as everywhere.)
- Plain words on anything tappable; zine wording only on decoration.
- 4.5:1 text contrast, touch targets >= 44 px, color never the only signal.
- Images: under 300 KB in all; cut-outs max 360 px tall; the raw photo max 480 px tall, 3:4.
- No new API, no server change; the app screens keep their phone column.

## Files

| File | Responsibility |
|---|---|
| `backend/scripts/landing_assets.py` | Make the landing images from the demo photos with the real models |
| `backend/tests/test_landing_assets.py` | Resize / crop helpers of that script |
| `frontend/public/landing/*.webp` | The committed images (10 files) |
| `frontend/src/lib/walkthrough.js` | Scenes, cover lines, image paths, timeline math (pure) |
| `frontend/tests/walkthrough.test.mjs` | Timeline tests |
| `frontend/src/components/landing/useWalkthrough.js` | The clock hook |
| `frontend/src/components/landing/scenes/{Snap,Tag,Today,Wear}Scene.js` | One scene each, from `p` |
| `frontend/src/components/landing/Walkthrough.js` | Phone frame, current scene, caption, pause / play, still strip |
| `frontend/src/components/zine/ZineShell.js` | `full` width option |
| `frontend/src/pages/index.js` | The landing layout (also `/login`) |
| `frontend/src/styles/globals.css` | `wt-*` styles |

---

### Task 1: Landing images from the real models

**Files:**
- Create: `backend/scripts/landing_assets.py`
- Create: `backend/tests/test_landing_assets.py`
- Create: `frontend/public/landing/*.webp` (generated)

**Interfaces:**
- Produces: `/landing/navy-tee.webp`, `black-polo`, `cream-graphic-tee`, `light-jeans`, `black-jeans`, `black-canvas`, `green-sneakers`, `navy-cap`, `black-cap` (cut-outs, transparent) and `/landing/navy-tee-photo.webp` (the raw photo, 3:4). The script prints each piece's real tags; Task 2 copies the navy tee's into `TAGGED`.

- [x] **Step 1: Write the failing test**

```python
# backend/tests/test_landing_assets.py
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
    Image.new(mode, (w, h), (10, 20, 30, 255) if mode == "RGBA" else (10, 20, 30)).save(buf, "PNG")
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
```

- [x] **Step 2: Run it to see it fail**

Run: `cd backend && .venv\Scripts\python -m pytest tests/test_landing_assets.py -v`
Expected: FAIL / ERROR, `landing_assets.py` does not exist.

- [x] **Step 3: Write the script**

```python
# backend/scripts/landing_assets.py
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
        out = io.BytesIO()
        img.save(out, "WEBP", quality=quality, method=6)
        return out.getvalue()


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
```

- [x] **Step 4: Run the tests to see them pass**

Run: `cd backend && .venv\Scripts\python -m pytest tests/test_landing_assets.py -v`
Expected: 4 passed.

- [x] **Step 5: Make the images**

Run: `cd backend && .venv\Scripts\python scripts/landing_assets.py --photos demo_photos --out ../frontend/public/landing`
Expected: 10 lines, one per image, ending `total: ... KB (budget 300 KB)` under 300. Note the navy tee's printed tags (for Task 2). Open two or three of the WebP files and look at them: clean cut-outs, transparent background, nothing cropped off.

Done 2026-12-08, with three changes found by looking at the images: white-sneakers (white on white) came out with holes in its mask, so the look uses black-canvas; the script now refuses a cut-out the models flagged for review; and `drop_islands` clears loose specks (the black cap's brim) after the resize, finding shapes on solid pixels so faint halos don't join them (2 more tests). Total 92 KB.

- [x] **Step 6: Commit**

```bash
git add backend/scripts/landing_assets.py backend/tests/test_landing_assets.py frontend/public/landing
git commit -m "feat(landing): real cut-outs of the demo photos for the landing walkthrough"
```

---

### Task 2: The walkthrough timeline

**Files:**
- Create: `frontend/src/lib/walkthrough.js`
- Test: `frontend/tests/walkthrough.test.mjs`

**Interfaces:**
- Consumes: the image names from Task 1; the navy tee's tags it printed.
- Produces: `LOOP_MS` (16000); `SCENES` = `[{id, from, to, line, title, caption}]` with ids `snap`, `tag`, `today`, `wear`; `COVER_LINES` = `[{id, page, text, scene}]` with ids `snap`, `today`, `learn`; `PHOTO` (string); `LOOK` = `[{slot, src, h}]` for `cap`, `top`, `bottom`, `shoes`; `REEL_EXTRAS` = `{cap: [src], top: [src, src], bottom: [src], shoes: [src]}`; `TAGGED` (string); `wrap(ms)`, `sceneAt(ms) -> scene`, `progressIn(ms) -> 0..1`, `startOf(id) -> ms`, `stage(p, marks) -> count`.

- [x] **Step 1: Write the failing test**

```js
// frontend/tests/walkthrough.test.mjs
// Landing walkthrough (openspec/changes/landing-desktop): the timeline.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COVER_LINES, LOOK, LOOP_MS, REEL_EXTRAS, SCENES, progressIn, sceneAt, stage, startOf, wrap,
} from "../src/lib/walkthrough.js";

test("four scenes in order fill the loop with no gaps", () => {
  assert.deepEqual(SCENES.map((s) => s.id), ["snap", "tag", "today", "wear"]);
  assert.equal(SCENES[0].from, 0);
  SCENES.slice(1).forEach((s, i) => assert.equal(s.from, SCENES[i].to));
  assert.equal(SCENES.at(-1).to, LOOP_MS);
  SCENES.forEach((s) => assert.ok(s.caption.length > 10 && s.title));
});

test("sceneAt and progressIn follow the clock, and it loops", () => {
  assert.equal(sceneAt(0).id, "snap");
  assert.equal(sceneAt(3999).id, "snap");
  assert.equal(sceneAt(4000).id, "tag");
  assert.equal(sceneAt(12000).id, "today");
  assert.equal(sceneAt(15999).id, "wear");
  assert.equal(sceneAt(LOOP_MS).id, "snap");
  assert.equal(sceneAt(-1).id, "wear");
  assert.equal(progressIn(2000), 0.5);
  assert.equal(progressIn(4000), 0);
  assert.equal(wrap(LOOP_MS + 5), 5);
});

test("each cover line jumps to a real scene, and every scene lights a line", () => {
  assert.deepEqual(COVER_LINES.map((l) => l.page), ["P.03", "P.07", "P.12"]);
  COVER_LINES.forEach((l) => assert.ok(SCENES.some((s) => s.id === l.scene)));
  SCENES.forEach((s) => assert.ok(COVER_LINES.some((l) => l.id === s.line)));
  assert.equal(startOf("today"), 8000);
  assert.equal(startOf("nope"), 0);
});

test("stage counts the marks passed", () => {
  assert.equal(stage(0, [0.2, 0.5]), 0);
  assert.equal(stage(0.2, [0.2, 0.5]), 1);
  assert.equal(stage(1, [0.2, 0.5]), 2);
});

test("the look is head to toe and every reel ends on its piece", () => {
  assert.deepEqual(LOOK.map((p) => p.slot), ["cap", "top", "bottom", "shoes"]);
  LOOK.forEach((p) => {
    assert.match(p.src, /^\/landing\/.+\.webp$/);
    assert.ok(REEL_EXTRAS[p.slot].length >= 1);
  });
});
```

- [x] **Step 2: Run it to see it fail**

Run: `cd frontend && npm test`
Expected: FAIL, `Cannot find module ... src/lib/walkthrough.js`.

- [x] **Step 3: Write the module**

```js
// frontend/src/lib/walkthrough.js
// The landing walkthrough (openspec/changes/landing-desktop): four scenes on
// a 16 s loop, the cover line each one lights, and the images. Pure.

export const LOOP_MS = 16000;

const img = (name) => `/landing/${name}.webp`;

export const SCENES = [
  { id: "snap", from: 0, to: 4000, line: "snap", title: "Snap",
    caption: "Lay it flat. The outline turns green, and it takes the photo itself." },
  { id: "tag", from: 4000, to: 8000, line: "snap", title: "Cut out and tagged",
    caption: "The AI cuts it out and tags it: what it is, its color, its style." },
  { id: "today", from: 8000, to: 13000, line: "today", title: "Today",
    caption: "Every morning it dresses you from your own clothes, for today's weather." },
  { id: "wear", from: 13000, to: 16000, line: "learn", title: "Wear it",
    caption: "Wear what you like. It learns your taste." },
];

export const COVER_LINES = [
  { id: "snap", page: "P.03", text: "Snap your clothes", scene: "snap" },
  { id: "today", page: "P.07", text: "Today's outfit, from the weather", scene: "today" },
  { id: "learn", page: "P.12", text: "It learns what you like", scene: "wear" },
];

export const PHOTO = img("navy-tee-photo");

// Heights (px) on the phone screen, head to toe.
export const LOOK = [
  { slot: "cap", src: img("navy-cap"), h: 40 },
  { slot: "top", src: img("navy-tee"), h: 112 },
  { slot: "bottom", src: img("light-jeans"), h: 150 },
  { slot: "shoes", src: img("black-canvas"), h: 36 },
];

// What each reel spins past before it stops on the look's piece.
export const REEL_EXTRAS = {
  cap: [img("black-cap")],
  top: [img("black-polo"), img("cream-graphic-tee")],
  bottom: [img("black-jeans")],
  shoes: [img("green-sneakers")],
};

// The navy tee's real tags (printed by backend/scripts/landing_assets.py).
export const TAGGED = "Navy t-shirt · top · casual";

export function wrap(ms) {
  return ((ms % LOOP_MS) + LOOP_MS) % LOOP_MS;
}

export function sceneAt(ms) {
  const t = wrap(ms);
  return SCENES.find((s) => t >= s.from && t < s.to) || SCENES[0];
}

/** 0..1 through the scene that is on at ms. */
export function progressIn(ms) {
  const t = wrap(ms);
  const s = sceneAt(t);
  return Math.min(1, Math.max(0, (t - s.from) / (s.to - s.from)));
}

export function startOf(sceneId) {
  const s = SCENES.find((x) => x.id === sceneId);
  return s ? s.from : 0;
}

/** How many of the marks (fractions of a scene) p has passed. */
export function stage(p, marks) {
  return marks.filter((m) => p >= m).length;
}
```

Then set `TAGGED` to the navy tee's real tags from Task 1 Step 5 (color, subcategory, category, first style tag), e.g. `"Navy t-shirt · top · casual"`.

Done: the real tags put minimalist first, so `TAGGED` is `"Navy t-shirt · top · minimalist"`.

- [x] **Step 4: Run the tests to see them pass**

Run: `cd frontend && npm test`
Expected: all pass (54 + 5 new).

- [x] **Step 5: Commit**

```bash
git add frontend/src/lib/walkthrough.js frontend/tests/walkthrough.test.mjs
git commit -m "feat(landing): the walkthrough timeline (four scenes, cover lines, images)"
```

---

### Task 3: The walkthrough (clock, scenes, phone)

**Files:**
- Create: `frontend/src/components/landing/useWalkthrough.js`
- Create: `frontend/src/components/landing/scenes/SnapScene.js`, `TagScene.js`, `TodayScene.js`, `WearScene.js`
- Create: `frontend/src/components/landing/Walkthrough.js`
- Modify: `frontend/src/styles/globals.css` (append the `wt-*` block)

**Interfaces:**
- Consumes: everything Task 2 produces; `OUTLINES.top` from `lib/capture/outlines.js`; `Seal` from `components/zine/Stamps.js`; `useMotion()` from `lib/motion.js` (`{ level: "full" | "calm" | "none" }`).
- Produces: `useWalkthrough(ref) -> { t, scene, playing, setPlaying, jump(sceneId), still }`; `<Walkthrough clock frameRef />`.

This task is UI: its check is the browser pass in Task 5, plus `next build` here.

- [x] **Step 1: The clock hook**

```js
// frontend/src/components/landing/useWalkthrough.js
import { useCallback, useEffect, useRef, useState } from "react";
import { useMotion } from "../../lib/motion";
import { sceneAt, startOf, wrap } from "../../lib/walkthrough";

/**
 * The walkthrough's clock. It runs only while playing, on screen and in a
 * visible tab; reduced motion or calm mode stop it for good (`still`).
 */
export function useWalkthrough(ref) {
  const { level } = useMotion();
  const still = level !== "full";
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const tRef = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, still]);

  useEffect(() => {
    const update = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const running = playing && onScreen && tabVisible && !still;
  useEffect(() => {
    if (!running) return undefined;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      tRef.current = wrap(tRef.current + (now - last));
      last = now;
      setT(tRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const jump = useCallback((sceneId) => {
    tRef.current = startOf(sceneId);
    setT(tRef.current);
    setPlaying(true);
  }, []);

  return { t, scene: sceneAt(t), playing, setPlaying, jump, still };
}
```

- [x] **Step 2: Scene 1, snap**

```js
// frontend/src/components/landing/scenes/SnapScene.js
import React from "react";
import { OUTLINES } from "../../../lib/capture/outlines";
import { PHOTO, stage } from "../../../lib/walkthrough";

// The guided camera (CLAUDE.md 10): checks pass one by one, the outline
// turns green, the shutter flashes.
const CHECKS = ["Good light", "Steady", "Plain background", "Fills the outline"];
const POINTS = OUTLINES.top[0].map(([x, y]) => `${x * 300},${y * 400}`).join(" ");

export default function SnapScene({ p }) {
  const passed = stage(p, [0.15, 0.3, 0.45, 0.6]);
  return (
    <div className="absolute inset-0 bg-[#2B2A27] overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
      <img src={PHOTO} alt="" className="absolute inset-0 w-full h-full object-cover" />
      <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <polygon points={POINTS} fill="none" stroke="#FFFFFF" strokeWidth="3" strokeDasharray="8 7" />
        <polygon
          points={POINTS}
          fill="none"
          stroke="#8FE3A1"
          strokeWidth="6"
          pathLength="100"
          strokeDasharray={`${passed * 25} 100`}
          className="wt-outline"
        />
      </svg>
      <ul className="absolute left-3 bottom-3 px-2 py-1 bg-[#1C1A17]/70 text-[11px] leading-5 font-bold text-white">
        {CHECKS.map((c, i) => (
          <li key={c} className={i < passed ? "text-[#8FE3A1]" : ""}>
            {i < passed ? "✓" : "●"} {c}
          </li>
        ))}
      </ul>
      {/* Not at p = 1 (the still strip): with animations off the flash would stay white. */}
      {p >= 0.82 && p < 1 && <div className="wt-flash absolute inset-0 bg-white pointer-events-none" />}
    </div>
  );
}
```

- [x] **Step 3: Scene 2, cut out and tagged**

```js
// frontend/src/components/landing/scenes/TagScene.js
import React from "react";
import { LOOK, PHOTO, TAGGED, stage } from "../../../lib/walkthrough";

// The background falls away (SAM2), then the receipt prints the tags.
const STEPS = ["Queued ✓", "Cut out (SAM2) ✓", "Tagged (OpenFashionCLIP) ✓"];

export default function TagScene({ p }) {
  const cut = p >= 0.12;
  const shown = stage(p, [0.3, 0.42, 0.54, 0.68]);
  return (
    <div className="absolute inset-0 bg-zine-card">
      <div className="absolute inset-x-0 top-4 h-[56%] flex items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
        <img src={PHOTO} alt="" className={`wt-fade absolute h-full object-cover ${cut ? "opacity-0" : "opacity-100"}`} />
        {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
        <img src={LOOK[1].src} alt="" className={`wt-fade relative h-[78%] object-contain ${cut ? "opacity-100" : "opacity-0"}`} />
      </div>
      <div className="absolute left-4 right-4 bottom-4 bg-white border border-dashed border-zine-ink-muted px-3 py-2 text-[10px] leading-5 font-bold uppercase">
        <p className="text-center text-zine-ink-muted tracking-widest">adding to your closet</p>
        {STEPS.map((s, i) => (
          <p key={s} className={`wt-line ${i < shown ? "is-on" : ""}`}>{s}</p>
        ))}
        <p className={`wt-line text-zine-tomato-text ${shown >= 4 ? "is-on" : ""}`}>{TAGGED}</p>
      </div>
    </div>
  );
}
```

- [x] **Step 4: Scene 3, today**

```js
// frontend/src/components/landing/scenes/TodayScene.js
import React from "react";
import { Seal } from "../../zine/Stamps";
import { LOOK, REEL_EXTRAS } from "../../../lib/walkthrough";

// A light copy of Today's reels (the real ones need a signed-in closet):
// each row spins past other pieces and stops, head to toe; the seal lands.
const CELL = 150;

function Reel({ piece, index, spin }) {
  const strip = [...REEL_EXTRAS[piece.slot], ...REEL_EXTRAS[piece.slot], piece.src];
  const at = spin ? strip.length - 1 : 0;
  return (
    <div className="relative overflow-hidden" style={{ width: CELL, height: piece.h }}>
      <div
        className="wt-reel flex"
        style={{ width: CELL * strip.length, translate: `${-at * CELL}px 0`, transitionDelay: `${index * 110}ms` }}
      >
        {strip.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- small static file
          <img key={i} src={src} alt="" className="object-contain shrink-0" style={{ width: CELL, height: piece.h }} />
        ))}
      </div>
    </div>
  );
}

export default function TodayScene({ p }) {
  return (
    <div className="absolute inset-0 bg-zine-card">
      <div className="flex items-end justify-between border-b-2 border-zine-ink mx-3 mt-3 pb-1">
        <span className="zine-display text-zine-tomato text-[34px] leading-none">fittr</span>
        <span className="zine-display text-[15px] leading-none pb-1">28°C &amp; clear</span>
      </div>
      <div className="mt-3 flex flex-col items-center gap-1">
        {LOOK.map((piece, i) => (
          <Reel key={piece.slot} piece={piece} index={i} spin={p >= 0.08} />
        ))}
      </div>
      {p >= 0.6 && (
        <span className="fx-stamp absolute right-3 bottom-3">
          <Seal big="91" caption="match" size={64} />
        </span>
      )}
    </div>
  );
}
```

- [x] **Step 5: Scene 4, wear it**

```js
// frontend/src/components/landing/scenes/WearScene.js
import React from "react";
import { Seal } from "../../zine/Stamps";
import { LOOK } from "../../../lib/walkthrough";

// A tap on Wear this, and the YES! stamp lands.
export default function WearScene({ p }) {
  return (
    <div className="absolute inset-0 bg-zine-card">
      <div className="mt-5 flex flex-col items-center gap-1 opacity-60">
        {LOOK.map((piece) => (
          // eslint-disable-next-line @next/next/no-img-element -- small static file
          <img key={piece.slot} src={piece.src} alt="" className="object-contain" style={{ height: piece.h }} />
        ))}
      </div>
      {p >= 0.4 && (
        <span className="fx-stamp absolute left-1/2 top-[34%] -translate-x-1/2">
          <Seal big="YES!" caption="logged" size={96} />
        </span>
      )}
      <span className={`zine-btn zine-btn-primary absolute left-4 right-4 bottom-4 ${p >= 0.25 && p < 0.4 ? "wt-pressed" : ""}`}>
        Wear this →
      </span>
    </div>
  );
}
```

- [x] **Step 6: The phone, caption, pause / play and the still strip**

```js
// frontend/src/components/landing/Walkthrough.js
import React from "react";
import SnapScene from "./scenes/SnapScene";
import TagScene from "./scenes/TagScene";
import TodayScene from "./scenes/TodayScene";
import WearScene from "./scenes/WearScene";
import { SCENES, progressIn } from "../../lib/walkthrough";

// The landing walkthrough (openspec/changes/landing-desktop). On wide
// screens it plays inside a taped-on phone; on phones, in a plain panel.
// Reduced motion or calm mode: the four scenes as a still strip.
const VIEW = { snap: SnapScene, tag: TagScene, today: TodayScene, wear: WearScene };

function StillStrip() {
  return (
    <figure aria-label="How fittr works, in four steps" className="grid grid-cols-2 gap-3">
      {SCENES.map((s, i) => {
        const View = VIEW[s.id];
        return (
          <div key={s.id}>
            <div className="wt-still relative overflow-hidden border-2 border-zine-ink">
              <View p={1} />
            </div>
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] mt-1.5">
              {i + 1} · {s.title}
            </p>
            <p className="zine-note text-[15px] leading-snug">{s.caption}</p>
          </div>
        );
      })}
    </figure>
  );
}

export default function Walkthrough({ clock, frameRef }) {
  const { t, scene, playing, setPlaying, still } = clock;
  if (still) return <StillStrip />;
  const View = VIEW[scene.id];
  const number = SCENES.indexOf(scene) + 1;
  return (
    <figure ref={frameRef} className="wt relative mx-auto" aria-label="How fittr works, a short looping demo">
      <span className="zine-tape hidden lg:block" style={{ left: 30, top: -10 }} aria-hidden="true" />
      <div className="wt-phone">
        <div className="wt-screen relative overflow-hidden">
          <View key={scene.id} p={progressIn(t)} />
        </div>
      </div>
      <figcaption className="mt-3 flex items-start gap-3">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          aria-pressed={!playing}
          aria-label={playing ? "Pause the demo" : "Play the demo"}
          className="zine-btn zine-btn-paper shrink-0 w-11 h-11 px-0"
        >
          <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
        </button>
        <span>
          <b className="block text-[10px] uppercase tracking-[0.1em]">
            {number} / {SCENES.length} · {scene.title}
          </b>
          <span className="zine-note text-[17px] leading-snug">{scene.caption}</span>
        </span>
      </figcaption>
    </figure>
  );
}
```

- [x] **Step 7: Styles** (append to `frontend/src/styles/globals.css`)

```css
/* Landing walkthrough (openspec/changes/landing-desktop). Phones: a plain
   panel; wide screens: a taped-on phone tilted 2 degrees (calm mode and
   reduced motion straighten it through --zine-tilt). */
.wt-phone { border: 2px solid #1C1A17; background: #FFFDF7; }
.wt-screen { height: 460px; }
.wt-still { height: 420px; }
.wt-outline { transition: stroke-dasharray 300ms ease-out; }
.wt-fade { transition: opacity 600ms ease-out; }
.wt-line { opacity: 0; translate: 0 4px; transition: opacity 240ms ease-out, translate 240ms ease-out; }
.wt-line.is-on { opacity: 1; translate: 0 0; }
.wt-reel { transition: translate 560ms cubic-bezier(0.2, 0.85, 0.25, 1); }
@keyframes wt-flash { from { opacity: 0.9; } to { opacity: 0; } }
.wt-flash { animation: wt-flash 450ms ease-out both; }
.zine .zine-btn.wt-pressed { transform: translate(2px, 2px); box-shadow: 2px 2px 0 0 #1C1A17 !important; }
.wt-cover-line.is-on { background: rgba(232, 181, 58, 0.45); }
@media (min-width: 1024px) {
  .wt { width: 320px; rotate: calc(2deg * var(--zine-tilt)); }
  .wt-phone { padding: 12px 10px 18px; }
  .zine .wt-phone { box-shadow: 6px 6px 0 0 #1C1A17 !important; }
  .wt-screen { height: 560px; border: 2px solid #1C1A17; }
}
```

- [x] **Step 8: Build to catch mistakes**

Run: `cd frontend && npx next build` (in a copy with the Next 15 packages installed; see Task 5)
Expected: `Compiled successfully`, all pages generated.

- [x] **Step 9: Commit**

```bash
git add frontend/src/components/landing frontend/src/styles/globals.css
git commit -m "feat(landing): the walkthrough: four scenes in a phone, pause / play, still strip"
```

---

### Task 4: The landing layout

**Files:**
- Modify: `frontend/src/components/zine/ZineShell.js` (the `main` class list; the props)
- Modify: `frontend/src/pages/index.js` (replace `CoverArt`, the old `COVER_LINES` and the cover panel)

**Interfaces:**
- Consumes: `useWalkthrough`, `Walkthrough` (Task 3); `COVER_LINES` (Task 2).
- Produces: `ZineShell` prop `full` (boolean).

- [x] **Step 1: `full` width in ZineShell**

In `ZineShell`'s signature add `full = false`, and give `main` this width class instead of the current `wide` expression:

```js
${full ? "max-w-md lg:max-w-[1150px]" : wide ? "max-w-md md:max-w-3xl" : "max-w-md"}
```

- [x] **Step 2: The page**

Replace the body of `frontend/src/pages/index.js` (keep the imports it still uses and the `signIn` logic):

```js
import React, { useRef, useState } from "react";
import Link from "next/link";
import ZineShell from "../components/zine/ZineShell";
import Notice from "../components/zine/Notice";
import Walkthrough from "../components/landing/Walkthrough";
import { useWalkthrough } from "../components/landing/useWalkthrough";
import { useAuth } from "../hooks/useAuth";
import { describeSignInError } from "../lib/authErrors";
import { COVER_LINES } from "../lib/walkthrough";

const STEPS = [
  ["01", "Snap", "Lay a piece flat. The camera guides you and takes the photo itself."],
  ["02", "Dress", "Every morning fittr picks an outfit from your clothes, for the weather."],
  ["03", "Learn", "Wear what you like. It learns your taste and your colors."],
];

/** Landing + sign-in (Google only, CLAUDE.md 3.1). /login renders this too. */
export default function LandingPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const frameRef = useRef(null);
  const clock = useWalkthrough(frameRef);

  const signIn = async () => {
    setError("");
    setStarting(true);
    try {
      await signInWithGoogle(); // the browser goes to Google next
    } catch (err) {
      setError(describeSignInError(err));
      setStarting(false);
    }
  };

  return (
    <ZineShell title="The closet zine" requireAuth={false} nav={false} full>
      <div className="lg:grid lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:items-center lg:min-h-[calc(100vh-7rem)]">
        <div>
          <div className="flex justify-between text-[11px] font-bold tracking-[0.04em]">
            <span>VOL. 1 — ISSUE #001</span>
            <span>FREE · EVERY DAY</span>
          </div>
          <h1 className="zine-display text-[116px] lg:text-[190px] leading-[0.86] mt-1.5">fittr</h1>
          <p className="zine-note text-2xl lg:text-4xl mt-1">the closet zine that dresses you</p>

          <ol className="mt-5 border-t-2 border-dashed border-zine-ink">
            {COVER_LINES.map((line) => (
              <li key={line.id} className="border-b-2 border-dashed border-zine-ink">
                <button
                  type="button"
                  onClick={() => clock.jump(line.scene)}
                  aria-current={!clock.still && clock.scene.line === line.id ? "step" : undefined}
                  className={`wt-cover-line zine-row w-full text-left flex items-baseline gap-3 min-h-[48px] py-2 ${
                    !clock.still && clock.scene.line === line.id ? "is-on" : ""
                  }`}
                >
                  <span className="text-[11px] font-bold text-zine-tomato-text w-10 shrink-0">{line.page}</span>
                  <span className="zine-display text-[22px] lg:text-[28px] leading-[1.05]">{line.text}</span>
                </button>
              </li>
            ))}
          </ol>

          {user ? (
            <Link href="/dashboard" className="zine-btn zine-btn-primary zine-btn-lg w-full lg:w-auto lg:px-10 mt-6">
              Open today&apos;s outfit →
            </Link>
          ) : (
            <button
              type="button"
              onClick={signIn}
              disabled={starting || loading}
              className="zine-btn zine-btn-primary zine-btn-lg w-full lg:w-auto lg:px-10 mt-6"
            >
              {starting ? "Opening Google..." : "Continue with Google →"}
            </button>
          )}
          <p className="text-[11px] text-zine-ink-muted mt-2.5 leading-snug">
            {user ? `Signed in as ${user.email}.` : "Google sign-in only. fittr never sees your password."}
          </p>
          {error && <Notice title="Sign-in didn't start">{error}</Notice>}
        </div>

        <div className="mt-10 lg:mt-0">
          <Walkthrough clock={clock} frameRef={frameRef} />
        </div>
      </div>

      <section aria-labelledby="how-title" className="mt-14 border-t-2 border-zine-ink pt-4">
        <h2 id="how-title" className="text-xs font-bold uppercase tracking-[0.08em]">How it works</h2>
        <ol className="mt-3 grid gap-5 lg:grid-cols-3">
          {STEPS.map(([n, title, text]) => (
            <li key={n} className="border-t-2 border-dashed border-zine-ink pt-3">
              <span className="zine-display text-[28px] leading-none">{n} {title}</span>
              <p className="text-xs leading-relaxed mt-2">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="flex items-end justify-between mt-10">
        <span className="zine-barcode w-36" aria-hidden="true" />
        <span className="text-[10px] font-bold">9 771 024 006 001</span>
      </div>
    </ZineShell>
  );
}
```

- [x] **Step 3: Tests and build**

Run: `cd frontend && npm test` then `npx next build` (Next 15 copy).
Expected: all tests pass; `Compiled successfully`; `/` and `/login` generated.

- [x] **Step 4: Commit**

```bash
git add frontend/src/components/zine/ZineShell.js frontend/src/pages/index.js
git commit -m "feat(landing): full-window layout: cover and sign-in left, walkthrough right"
```

---

### Task 5: Check it in a browser, then the docs

**Files:**
- Modify: `CLAUDE.md` (section 3, one bullet), `COLLABORATORS.md` (progress log), this file (tick the boxes)

- [x] **Step 1: Serve the branch**

In the scratchpad worktree (Next 15 packages installed): `git checkout --detach feat/landing-desktop`, then `npx next dev -H 127.0.0.1 -p 3057` with `INTERNAL_API_URL=http://127.0.0.1:5055` (no backend needed for the signed-out page).

- [x] **Step 2: Look at it**

With Playwright, at 1440x900, 1280x800 and 390x844, screenshot `/` and check:
- Wide: two columns, the phone tilted and taped, the sign-in button visible without scrolling; phone: one column, walkthrough under the button, no phone frame.
- It loops through the four scenes; the matching cover line is highlighted.
- Pause stops it (the scene stays), Play resumes; clicking "P.07" jumps to the Today scene.
- Emulate `prefers-reduced-motion: reduce`: the still strip of four frames, nothing moves.
- No console errors; `document.documentElement.scrollWidth <= clientWidth` (no sideways scroll).
- Image weight: sum of the `/landing/*.webp` transfer sizes < 300 KB.

Fix what's wrong, each fix its own commit.

Done 2026-12-08 (production build, port 3058, and dev on 3057). Found and fixed: the snap scene cover-cropped the 3:4 photo into a narrower screen, cutting the sleeves off under the outline (now contain / meet); the still frames were 420 px, so the Wear this button covered the shoes (now 460 px), and two columns at 390 px wrapped the labels (one column below `sm`). Also checked: calm mode shows the still strip; no sideways scroll at any width; the only console lines are the signed-out `/api/users/me` and `/api/auth/refresh` 401s, as before. Playwright's window ran at 2 frames a second on every page, even a hidden one (the browser, not the page); the clock counts real time, so the scenes still land on time.

- [x] **Step 3: Docs**

`CLAUDE.md` section 3, a bullet after "Newcomer tutorial":

```markdown
   - **Landing page (2026-12-08):** fills a desktop window (layout A: the cover and sign-in on the left, a looping walkthrough in a taped-on phone on the right; one column on phones). Four scenes (snap, cut out and tagged, today, wear it) built from the app's own outline, seal and receipt and the real cut-outs of the demo photos (`frontend/public/landing/`, made by `backend/scripts/landing_assets.py`). Pause / play, pauses off screen; reduced motion or calm mode show a still strip; the walkthrough is silent. The app screens keep their phone column. Design: `openspec/changes/landing-desktop/`.
```

`COLLABORATORS.md`: a progress-log row at the top, dated 2026-12-08, saying what changed, that the cut-outs are Johnfranz's demo clothes (his choice), how it was checked, and the test counts.

- [x] **Step 4: Commit**

```bash
git add CLAUDE.md COLLABORATORS.md openspec/changes/landing-desktop/tasks.md
git commit -m "docs: the landing page in the spec, its OpenSpec tasks and the progress log"
```
