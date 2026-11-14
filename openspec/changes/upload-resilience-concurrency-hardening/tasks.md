# Tasks

## 1. Backend Error Handling & Concurrency Hardening

- [x] 1.1 Register explicit HTTP 413 (Payload Too Large) and HTTP 415 (Unsupported Media Type) JSON error handlers in `backend/app/core/middleware.py` and verify via `backend/tests/test_items.py`.
- [x] 1.2 Configure SQLite Write-Ahead Logging (`PRAGMA journal_mode=WAL;`) and `PRAGMA busy_timeout=5000;` on SQLAlchemy engine connection in `backend/app/__init__.py` and verify with database tests.
- [x] 1.3 Add defensive exception handling in `backend/app/tasks/cv_pipeline.py` to transition `AsyncJob.status` to `FAILED` with diagnostic error message upon any unhandled worker error, and verify via unit test.

## 2. Frontend Pre-processing & Resilient Deserialization

- [x] 2.1 Implement client-side image downscaling and compression utility in `frontend/src/lib/imageCompression.js` using browser Canvas API to limit dimensions to 2000px and file size under 4MB.
- [x] 2.2 Refactor `apiRequest()` in `frontend/src/lib/api.js` with a resilient response extractor that safely parses JSON or falls back to human-readable error summaries for HTML/plain-text responses without throwing `SyntaxError`.
- [x] 2.3 Implement a single-flight promise lock for authentication token renewal in `frontend/src/lib/api.js` to serialize concurrent 401 refresh calls.

## 3. Wardrobe Upload Integration & UI Polish

- [x] 3.1 Integrate client-side image compression into `frontend/src/pages/wardrobe/upload.js` prior to form submission and verify payload size reduction.
- [x] 3.2 Update `frontend/src/pages/wardrobe/upload.js` to surface formatted error feedback from `apiRequest()` when server limits or network issues occur.

## 4. End-to-End Verification

- [x] 4.1 Execute full backend test suite (`pytest`) and verify all items, auth, and pipeline tests pass cleanly.
- [x] 4.2 Run frontend production build (`npm run build`) to verify bundle compilation and type/syntax cleanliness.

