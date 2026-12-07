# Tasks

## 1. Backend

- [x] 1.1 `cv/capture.py` table + match rule; `select_label(subcategories=)`
- [x] 1.2 `FashionModels.capture_probabilities`; `backend.ready_models`; API warm-up in both modes
- [x] 1.3 `POST /api/capture/check` (schema, frame guard, 503 path, rate limit)
- [x] 1.4 Upload: `capture_type`, `capture_checks`, `items.capture_type`, pipeline family restriction

## 2. Frontend

- [x] 2.1 `lib/capture/checks.js` + `outlines.js` + `typeCheck.js` with `node --test` tests
- [x] 2.2 Thrift Zine tokens + fonts (additive)
- [x] 2.3 Capture flow: type picker, live guide, receipt; gallery fallback

## 3. Verification and docs

- [x] 3.1 `pytest` green; real-model test of the check on real photos; timing over HTTP on 127.0.0.1 (GPU) and in Docker (CPU)
- [x] 3.2 Browser run of the capture page with a fake camera feed: auto-capture end to end (real models), busy background, "Shoot anyway", stand-in mode
- [x] 3.3 CLAUDE.md (sections 5, 6, 10, 11), COLLABORATORS.md status, README

## Not verified here

- A real phone camera over HTTPS (needs the app served over HTTPS or a tunnel). The
  browser run used a canvas stream in place of the camera; the thresholds for
  checks 2-4 are tuned on that and on synthetic frames, and may need adjusting
  on real lighting.
