# Tasks

## 1. Backend

- [ ] 1.1 `cv/capture.py` table + match rule; `select_label(subcategories=)`
- [ ] 1.2 `FashionModels.capture_probabilities`; `backend.ready_models`; API warm-up in both modes
- [ ] 1.3 `POST /api/capture/check` (schema, frame guard, 503 path, rate limit)
- [ ] 1.4 Upload: `capture_type`, `capture_checks`, `items.capture_type`, pipeline family restriction

## 2. Frontend

- [ ] 2.1 `lib/capture/checks.js` + `outlines.js` with `node --test` tests
- [ ] 2.2 Thrift Zine tokens + fonts (additive)
- [ ] 2.3 Capture flow: type picker, live guide, receipt; gallery fallback

## 3. Verification and docs

- [ ] 3.1 `pytest` green; real-model test of the check on real photos; timing over HTTP on 127.0.0.1
- [ ] 3.2 Browser run of the capture page (fake camera feed), upload end to end
- [ ] 3.3 CLAUDE.md (sections 5, 10.1, 11), COLLABORATORS.md status, README
