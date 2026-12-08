# Proposal

## Why

The CV pipeline is only as good as its input. Dark, blurry, cut-off or
busy-background photos, or the wrong garment, are the main reason auto-tagging
gets things wrong. CLAUDE.md section 10 specifies guided capture: validation at
the Extract stage, so bad data is rejected at the source instead of cleaned up
after it is loaded. Phase 4 made the models real; this phase puts a guided
camera in front of them. Roadmap phase 4b.

## What Changes

- **`POST /api/capture/check`** (new, JWT): one small JPEG frame + the selected
  capture type -> `{type, match, confidence, top_label}` from OpenFashionCLIP
  zero-shot against the 8 section 10.1 prompts. Nothing stored, 2/s per user,
  < 500 ms. Reuses the already-loaded models (`cv/backend.py`), never a second
  copy. When the real models are not ready (stand-in active, or still loading)
  it answers `503 CHECK_UNAVAILABLE` at once, and the camera shows check 6 as
  "not checked" instead of guessing.
- **Upload reads `capture_type` and `capture_checks`.** The type fixes the
  category and limits the model's subcategory to that type's family (Top ->
  t-shirt/shirt/hoodie/..., Socks -> socks). Any failed check, or a guided upload
  without checks (gallery fallback), sets `needs_review`. Stored as
  `items.capture_type`. Uploads without `capture_type` are unchanged.
- **The API process warms the models up under Docker too** (before, only the
  worker did), so check 6 works from the first frame.
- **Frontend `/wardrobe/upload`** becomes the guided flow in the Thrift Zine
  style (team decision 2026-12-07, ahead of the 4c restyle): pick type -> live
  camera with a 4-part outline and the 6 checks (1-5 in the browser, 6 on the
  server) -> auto-capture after 800 ms all green -> processing receipt. The
  shutter and the gallery always work.

## Out of scope

- Restyling the rest of the app and the calm-mode toggle (Phase 4c). The
  capture screens honour `prefers-reduced-motion` meanwhile.
- Known problem #18 (color-rule labels).
- `DeviceMotionEvent` for check 2: frame difference alone is enough and works
  on every device; motion sensors need a permission prompt on iOS.
