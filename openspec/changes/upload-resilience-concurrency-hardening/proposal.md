# Proposal

## Why

Users uploading clothing images frequently encounter obscure "parse errors" caused by unhandled HTML responses (such as 413 Request Entity Too Large or proxy timeouts) when high-resolution or HEIC smartphone photos exceed payload limits, while client-side deserialization crashes without an informative message. In addition, multi-threaded background computer vision tasks cause database lock contention in local SQLite environments, and simultaneous API requests race to refresh authentication tokens. Resolving these issues now ensures a seamless upload experience, guards against data ingestion failures, and establishes a robust concurrency foundation for development and production.

## What Changes

- **Client-Side Image Optimization**: Introduce automated pre-upload image compression, resolution downscaling, and HEIC transcoding in the frontend browser before submission, keeping payloads well under size limits.
- **Resilient API Deserialization & Error Shielding**: Wrap client-side JSON parsing with a safe extraction fallback that catches HTML and non-JSON server error pages, surfacing meaningful error messages.
- **Backend Error Handling Hardening**: Register explicit JSON error handlers for HTTP 413 (Payload Too Large) and HTTP 415 (Unsupported Media Type) in Flask middleware to ensure errors always return valid JSON envelopes.
- **Database Concurrency Hardening (SQLite WAL Mode)**: Enable Write-Ahead Logging (`PRAGMA journal_mode=WAL;`) and configurable busy timeouts on SQLite connections to eliminate database lock contention during concurrent background CV pipeline processing.
- **Single-Flight Token Refresh Mutex**: Implement a deduplicating promise lock around client token refresh operations to prevent parallel race conditions and session drops.

## Capabilities

### New Capabilities
- `wardrobe-ingestion`: Robust wardrobe item ingestion including client-side image compression, format normalization (HEIC/JPEG/PNG/WebP), size boundary enforcement, and guaranteed structured JSON error envelopes on upload failures.
- `concurrency-control`: Database write-ahead logging configuration and client-side single-flight authentication token refresh to eliminate lock contention and token invalidation races.

### Modified Capabilities
*(None - no prior durable specs registered in the repository)*

## Impact

- **Frontend**: `frontend/src/pages/wardrobe/upload.js`, `frontend/src/lib/api.js`, and image utility helpers. Added client-side canvas downscaling/compression and safe response parser.
- **Backend**: `backend/app/core/middleware.py`, `backend/app/api/items.py`, and database initialization in `backend/app/__init__.py`.
- **APIs**: Standardized JSON error response format (`{"error": "...", "details": "..."}`) for 413 and 415 HTTP status codes.
- **Dependencies**: No external native binaries required; uses standard browser Canvas / OffscreenCanvas APIs for compression and built-in SQLite PRAGMAs.

