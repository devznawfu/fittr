# Tasks

## 1. Backend

- [x] 1.1 `cv/weather_lookup.py` + `cv/color.py` (k-means) + `cv/heuristic.py` (stand-in moved out of the task)
- [x] 1.2 `cv/backend.py`: `CV_BACKEND`, availability check, reasons; `/api/health` reports it
- [x] 1.3 `cv/models.py` + `cv/segment.py` + `cv/classify.py`: SAM2-tiny, OpenFashionCLIP, zero-shot labels
- [x] 1.4 `cv_pipeline.py` orchestration: backend choice, fallback, honest steps, `items.cv_backend`
- [x] 1.5 Vector-space guard: `user_preference_vector.cv_backend`, candidates, scoring
- [x] 1.6 CLI: `flask cv-download`, `flask cv-wipe-items`; warm-up at start

## 2. Setup

- [x] 2.1 `requirements-cv.txt`, Dockerfile (CPU torch), `.gitignore` + `.dockerignore`, `.env.example` (no extra volume: the existing `./backend` bind mount carries `cv_weights/`)

## 3. Verification and docs

- [x] 3.1 `pytest` green (stand-in), `pytest -m models` green (real models), benchmark CPU + CUDA
- [x] 3.2 End to end: upload real photos through the API, check tags, cut-outs, ranges
- [x] 3.3 CLAUDE.md sections 3.4, 5, 7.3; COLLABORATORS.md status (#10, #17); README
