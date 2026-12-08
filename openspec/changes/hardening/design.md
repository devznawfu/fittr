# Phase 7: design and findings

## Bugs found and fixed (each with a test)

| Area | Problem | Fix |
|---|---|---|
| Engine | Every item took part, including pieces still processing or failed (no cut-out, no embedding), so a just-snapped top could be dressed as a raw photo | `items.status` is real: `processing` → `ready` / `failed`; engine, reels, capsule planner and closet stats use `ready` only; locking or scoring a piece that isn't ready is a `400` |
| Upload | A job nobody finishes (worker down, API restarted mid-job in thread-pool mode) left the camera's receipt polling forever | A job untouched for `JOB_STALE_MINUTES` (15) fails with a reason when polled; a late finish still lands; the receipt says "taking longer than usual" after 30 s |
| Worker | The failure step could be 123 characters for a `String(100)` column: Postgres refused it, so the failure itself was lost and the job stayed `processing` | Trimmed to fit; a test asserts the length |
| Queue | Redis down: every upload and feedback tap waited **64 s** (kombu's broker retries, plus Celery's result store) | Publish fails in ~1 s (timeouts, no publish retry, results not stored), then a 30 s circuit breaker skips the queue |
| Storage | A silent MinIO/S3 kept one upload waiting **111 s** (boto3: 60 s connect, legacy retries); a storage error was a bare 500 | 3 s connect / 10 s read / 2 attempts (6.5 s measured); upload answers `503 STORAGE_UNAVAILABLE` and saves nothing |
| Favorites | `is_favorite: "false"` was read as yes (`bool("false")`) | Only a real boolean; else `400` |
| Closet stats | "Layer this cream Cream jacket" (known problem #22) | The color is said once |
| demo-seed | Stopped with `429` under the new per-user limit (found in Phase 5 part 2) | Waits and retries |

## Failure checks run for real

Throwaway Redis container plus a real Celery worker: normal uploads go
through the worker; Redis stopped → `202` in 1.03 s, then 0.01 s, processed in
the API's pool; Redis back → the worker reconnects and the queue is used
again; worker stopped → the job waits in the queue and is processed when the
worker returns. Google's token exchange, Google's signing keys and Open-Meteo
(timeout, 5xx, bad payload) are covered by tests that stub the network.

## Load (Linux container like the live site: gunicorn 1x8, SQLite, local disk)

Simulated people open Today, spin, build a look, browse the closet and back
issues and load a photo, with ~3 s between rounds:

| People | Requests/s | Worst p95 | Errors |
|---|---|---|---|
| 20 | 37.6 | 42 ms | 0 |
| 50 | 58.2 | 0.7 s | 0 |
| 100 | 73.2 (one core's ceiling) | 1.2 s | 0 |

One process with 8 threads is bound to one CPU core by Python's GIL, so past
about 50 people at once requests queue instead of failing. A class demo is far
below that. Numbers include Docker Desktop's network hop on Windows.

## Decisions

- `items.status` is nullable (so the startup schema step can add it) with a
  model default of `ready`; uploads set `processing` explicitly.
- Stale jobs are failed lazily, when polled, rather than by a sweeper: no
  extra process, and it works the same with Celery and the thread pool.
- The preflight never creates an outfit (the engine dry run is read only) and
  removes its storage probe; a crashing check is a FAIL line, never a crash.
