# Design

## Modules

| File | Job |
|---|---|
| `app/tasks/cv_pipeline.py` | Orchestration only: Extract -> Transform -> Load, job progress, failure handling |
| `app/cv/backend.py` | Which backend runs: `CV_BACKEND` + whether the models can load; the reason when they can't |
| `app/cv/models.py` | Load-once-per-process SAM2-tiny + OpenFashionCLIP, CUDA if available; `cv-download` |
| `app/cv/segment.py` | SAM2 box-prompted mask -> transparent PNG cut-out; the stand-in mask |
| `app/cv/classify.py` | Zero-shot label table, label probabilities -> (category, subcategory, confidence, style tags) |
| `app/cv/color.py` | k-means (numpy, k=3) on masked pixels -> nearest palette name |
| `app/cv/weather_lookup.py` | (category, subcategory) -> `{min_temp, max_temp, rain_safe}` |
| `app/cv/heuristic.py` | The old stand-in (shape-based category, deterministic pseudo-embedding), kept for fallback and tests |

## Pipeline (one upload)

1. **Backend.** `auto`: models if they loaded, else the stand-in (reason logged once).
2. **Segment.** Downscale to 1024 px on the long side. Box prompt = the bounding box
   of the coarse border-color foreground (padded 4%), or a centred 90% box if that
   finds nothing. SAM2 returns 3 masks; keep the one with the highest predicted IoU.
   A mask covering < 5% or > 98% of the image is unreliable: use the stand-in mask
   and set `needs_review`.
3. **Color.** k-means (k=3, fixed seed) on up to 4,000 masked pixels; the biggest
   cluster is `color`, the next one `secondary_color` (nearest palette name, which
   keeps the names the color-theory rules know).
4. **Classify.** OpenFashionCLIP zero-shot over the label table in `classify.py`
   (about 25 labels in the 5 categories). Probabilities = softmax(100 * cosine).
   Category = the category with the most probability mass; confidence = that mass.
   With a category hint, the category is the hint, the subcategory is the best label
   inside it, and confidence is the hint's mass (low = the model disagrees with the
   user). `needs_review` if confidence < 0.55 (section 7.3). Style tags = the top 2
   onboarding styles (minimalist, casual, smart-casual, streetwear, classic, vintage).
5. **Embed.** The cut-out over white, through the OpenFashionCLIP image encoder,
   L2-normalized, 512-d.
6. **Weather.** Lookup by (category, subcategory), falling back to a per-category
   default. Applied for both backends.
7. **Load.** Item fields, `cv_backend`, job `result_data` (backend, confidence, device).

## Demo safety

- `auto` falls back on: missing package, missing weight file, load error (all
  reported by `/api/health` as `cv.reason`), or an exception during inference (that
  job only re-runs on the stand-in).
- `models` never falls back: the job fails with a readable message (section 9), the
  raw image is kept.
- Weights load with `local_files_only`: nothing downloads during a demo. Download
  happens only in `flask cv-download`.
- Model loading is warmed up at start (Celery `worker_process_init`, or a background
  thread for the local thread pool) so the first upload doesn't pay the 5-10 s load.
- Inference is serialized with a lock (the local pool has 3 threads; one GPU).

## Vector spaces

`items.cv_backend` and `user_preference_vector.cv_backend` are
`"sam2+openfashionclip"` or `"heuristic"` (NULL = heuristic, i.e. older rows).

- The taste vector is built from one space: the model space if any accepted/worn
  item is model-tagged, else the stand-in space.
- Cold start: the mean of the user's items in the model space if any, else the
  stand-in space.
- Candidate search: items in another space are treated like items without an
  embedding (eligible, ranked after comparable ones). Scoring gives them the neutral
  0.5 similarity. So a stand-in vector is never compared with a CLIP vector.

## Dependencies and setup

- `requirements-cv.txt`: torch, transformers (SAM2 support, >= 4.56), open_clip_torch.
  Base `requirements.txt` stays light; tests run on the stand-in.
- Weights in `CV_MODEL_DIR` (default `backend/cv_weights/`, git-ignored):
  `openfashionclip.pt` from the aimagelab GitHub release, and the SAM2 checkpoint in
  the Hugging Face cache under it.
- Docker: the backend image installs CPU torch (no 2 GB CUDA wheels), then
  `requirements-cv.txt`. Weights stay out of the image (`.dockerignore`); the existing
  `./backend:/app` bind mount gives both `backend` and `celery-worker` the host's
  `backend/cv_weights/`. Download once on the host, or with
  `docker compose run --rm backend flask --app run cv-download`. The worker runs one
  process (each process loads its own copy of the models).
- Mask clean-up (added during verification): SAM2-tiny's masks on busy photos had
  texture holes and specks (identical on CPU and GPU; SAM2-small was no better), so
  the chosen mask is closed, its enclosed holes filled and specks removed
  (`segment.clean_mask`, numpy; the hole fill runs on a 4x smaller grid because
  Pillow's flood fill is pure Python).
- License: OpenFashionCLIP weights are CC BY-NC 4.0 (non-commercial, cite the paper:
  Cartella et al., "OpenFashionCLIP", ICIAP 2023). SAM2 is Apache 2.0.

## Testing

- Default suite: `CV_BACKEND=heuristic` in `TestConfig`. Unit tests for the weather
  lookup, k-means colors, label selection (with and without a hint), backend
  selection and its reasons, the vector-space guard, and the pipeline with a fake
  model object (fallback in `auto`, failure in `models`).
- `@pytest.mark.models`: real models on real garment photos in
  `tests/fixtures/garments/`; skipped when the weights aren't present.
- `scripts/cv_benchmark.py`: per-stage timings, CPU vs CUDA, recorded in
  COLLABORATORS.md.
