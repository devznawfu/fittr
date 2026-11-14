# Design

## Context

Users uploading clothing images encounter unhandled HTML error responses resulting in syntax parse errors. The backend's `MAX_CONTENT_LENGTH` rejects files larger than 10MB, but lacks a registered JSON error handler for HTTP 413, returning Werkzeug's default HTML page. In the frontend, `apiRequest()` in `frontend/src/lib/api.js` directly calls `await response.json()` on response streams without fallback error shielding, propagating `SyntaxError: Unexpected token '<'` directly into the UI. Furthermore, background CV workers in `backend/app/tasks/cv_pipeline.py` contend for database write access against polling read requests, resulting in `sqlite3.OperationalError: database is locked`, and concurrent 401 responses trigger racing refresh token requests.

## Goals / Non-Goals

**Goals:**
- Provide automated client-side downscaling and compression before network dispatch, keeping garment uploads under 4MB and standardizing dimensions.
- Protect all frontend API interactions with resilient deserialization that converts HTML/plain-text gateway and server errors into clean, readable JSON errors.
- Ensure all backend error conditions (specifically HTTP 413 Request Entity Too Large and HTTP 415 Unsupported Media Type) return standardized JSON envelopes.
- Enable SQLite Write-Ahead Logging (WAL) and busy timeout to allow parallel reads and writes without lock contention in development.
- Implement a single-flight promise mutex for authentication token refresh in the frontend client.
- Ensure all failed background CV pipeline executions update the `AsyncJob` state to `FAILED` with diagnostics rather than hanging in `PROCESSING`.

**Non-Goals:**
- Replacing SQLite with mandatory PostgreSQL or Redis for local development.
- Adding heavy client-side native WASM image editing suites; browser Canvas API will be used for lean, high-performance compression.

## Decisions

### Decision 1: Browser Canvas / OffscreenCanvas for Client-Side Pre-flight
- **Choice**: Utilize browser-native `HTMLCanvasElement` / `createImageBitmap` / `OffscreenCanvas` to bound maximum dimensions (max 2000px) and compress to WebP (fallback JPEG at 0.85 quality).
- **Rationale**: Operates with zero extra npm bundle weight, processes images in under 100ms on modern devices, reduces upload bandwidth by 80-90%, and completely prevents 413 payload limits.
- **Alternatives Considered**: Direct raw uploads (risks frequent 413s on camera photos) or server-side downscaling (wastes network bandwidth and server RAM).

### Decision 2: Centralized Resilient Deserializer in `api.js`
- **Choice**: Read `response.text()` first, attempt `JSON.parse()`, and if parsing fails or an HTML document is returned, extract clean status/preview information into a structured `{ error, details }` object.
- **Rationale**: Fixes the issue globally for all endpoints (uploads, auth, analytics, jobs) across proxies, server crashes, and gateway timeouts.
- **Alternatives Considered**: Component-by-component try/catch blocks (fragile and prone to developer omission).

### Decision 3: SQLAlchemy SQLite WAL Listener
- **Choice**: Register an engine connect event in `backend/app/__init__.py`:
  ```python
  @event.listens_for(engine, "connect")
  def set_sqlite_pragma(dbapi_connection, connection_record):
      if isinstance(dbapi_connection, sqlite3.Connection):
          cursor = dbapi_connection.cursor()
          cursor.execute("PRAGMA journal_mode=WAL;")
          cursor.execute("PRAGMA busy_timeout=5000;")
          cursor.close()
  ```
- **Rationale**: WAL mode permits concurrent readers while a writer commits, and `busy_timeout=5000` tells SQLite to wait up to 5 seconds before raising `database is locked`. Automatically skips non-SQLite engines (PostgreSQL in production).
- **Alternatives Considered**: In-process threading locks (do not prevent contention across separate worker processes or reloads).

### Decision 4: Single-Flight Token Refresh Mutex
- **Choice**: Maintain a shared `refreshTokenPromise` in `api.js`. When a 401 occurs, if a refresh is already in-flight, subsequent requests await that existing promise instead of dispatching redundant refresh POST requests.
- **Rationale**: Eliminates race conditions where parallel calls trigger token rotation, invalidating subsequent refresh requests and logging users out.
- **Alternatives Considered**: Eager proactive token renewal timers (complex and inaccurate across tab suspensions).

## Risks / Trade-offs

- **[Risk] High-resolution Canvas memory spikes on mobile devices**
  → *Mitigation*: Use stepped downscaling via `createImageBitmap` with `{ resizeWidth, resizeHeight }` where available, releasing bitmap objects immediately after encoding.
- **[Risk] SQLite WAL creates `-wal` and `-shm` temporary files**
  → *Mitigation*: These files are managed automatically by SQLite and cleaned up on checkpointing; `.gitignore` already covers SQLite database files.
- **[Risk] HEIC format in older browsers without native decoding**
  → *Mitigation*: If canvas cannot decode a specific file format, fall back to uploading the original file with size boundary validation and graceful error messaging.

