# Proposal

## Why

CLAUDE.md section 3.4 locks SAM2 (segmentation) and OpenFashionCLIP (512-d
embedding + zero-shot classification) as the CV models, and forbids claiming
they run until they really do. Today `tasks/cv_pipeline.py` is a heuristic
stand-in (corner-color background removal, category from image shape, a
sine-wave "embedding") whose job steps still say "Executing SAM2". Known
problem #10. The stand-in also never fills `weather_suitability` (known
problem #17), so the engine's weather filter has nothing to filter on.

## What Changes

- **Real models in the worker:** SAM2-tiny (Hugging Face `transformers`,
  box-prompted) cuts the garment out; OpenFashionCLIP (open_clip ViT-B-32 with
  the aimagelab fine-tuned weights) classifies it zero-shot and embeds it.
  CUDA when available, CPU otherwise.
- **Labelled stand-in fallback (demo safety):** `CV_BACKEND=auto|models|heuristic`
  (default `auto`). `auto` uses the models whenever they load and falls back to
  the stand-in if they can't (missing packages or weights, load error, or an
  inference error mid-job). Every item records `items.cv_backend`; stand-in items
  always get `needs_review = true`; job steps name the backend actually used.
  `/api/health` reports which backend is active and why.
- **Never mix vector spaces:** `user_preference_vector.cv_backend` records which
  space the taste vector lives in. Items from the other space are never compared
  with it (neutral similarity, ranked after comparable items).
- **Section 7.3 complete:** k-means dominant colors on the masked pixels, a
  (category, subcategory) -> weather range lookup (fixes #17), and a category
  hint that restricts the zero-shot subcategory (no more "boots tagged trousers").
  Style tags come from zero-shot against the onboarding styles.
- **Setup:** `requirements-cv.txt`; `flask cv-download` fetches both weight
  files into `CV_MODEL_DIR`; Docker installs CPU torch and keeps weights in a
  volume; `flask cv-wipe-items` clears stand-in garments (team decision: wipe
  and re-upload rather than re-process).

## Out of scope

- Guided capture and `/api/capture/check` (Phase 4b). `cv/classify.py` is
  written so 4b can reuse it.
- Known problem #18 (color-rule labels): its own small fix.
- Re-processing old garments (the team chose wipe and re-upload).
