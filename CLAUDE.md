# fittr — System Specification

This is the **authoritative spec** for fittr. If the code, the README, or an old
plan disagrees with this file, this file wins. If you change a decision here, say
so in the commit message and update [COLLABORATORS.md](COLLABORATORS.md).

- **Course:** IT 3206N — Integrative Programming and Technologies, University of San Carlos (DCISM)
- **Project type:** group capstone. Development lead: Johnfranz. The rest of the team owns defense prep and testing (see COLLABORATORS.md).
- **Professor's hard requirement:** at least **1 internal API**, **2 external APIs**, and a **middleware** layer. Section 2 maps each one to the code. Every design choice below has to keep those four boxes clearly visible and easy to explain.

---

## 1. What fittr is

fittr is a digital wardrobe and outfit-styling web app. A student photographs their own clothes. The system:

1. removes the background and classifies each garment (category, color, style),
2. stores a vector embedding for each garment, and
3. suggests a complete outfit for today, based on the **weather**, **color theory**, and the user's own **accept / reject / worn** feedback.

Target user: a student or young adult who wants outfit help without thinking hard about it. The tone is calm and low-effort, not a fashion-retail app.

---

## 2. The integration requirement (what we defend)

Course framing: every integration answers three questions. **WHAT** moves (payload and contract), **HOW** it moves (transport and protocol), and **WHEN** it moves (trigger).

### 2.1 Internal API — the fittr REST API

| Question | Answer |
|---|---|
| Provider | Flask app in `backend/` (`app/api/*.py` blueprints) |
| Consumer | Next.js frontend in `frontend/` (all calls go through `frontend/src/lib/api.js`) |
| WHAT | JSON payloads defined by Pydantic schemas in `backend/app/schemas/`. Errors always use one shape: `{"error": {"code": "...", "message": "..."}}` |
| HOW | REST over HTTPS. JWT bearer token in the `Authorization` header. Refresh token in an httpOnly cookie |
| WHEN | Real-time request/response (synchronous), **except** garment upload, which is asynchronous (returns `202` + `job_id`, then the client polls) |
| Integration level | **L2 — Application / API level** |

It is "internal" because both the provider and the consumer belong to us, and the contract is ours to define and keep stable.

### 2.2 External API #1 — Google Identity (OAuth 2.0 / OpenID Connect)

| Question | Answer |
|---|---|
| Provider | Google (`accounts.google.com`, `oauth2.googleapis.com`) |
| Consumer | Our Flask API (`app/api/auth.py`). The browser only gets redirected; it never handles tokens from Google directly |
| WHAT | Authorization `code` in → **ID token (JWT)** out. We read the claims `sub`, `email`, `email_verified`, `name`, `picture` |
| HOW | HTTPS, OAuth 2.0 authorization-code flow, server-side code exchange with the client secret |
| WHEN | Real-time, once per sign-in |
| Integration level | L2 (API call), and it also gives us **single sign-on** (L4-style "one login") |

**This is the only way to sign in.** There is no email/password.

### 2.3 External API #2 — Open-Meteo (weather + geocoding)

| Question | Answer |
|---|---|
| Provider | Open-Meteo Forecast API (`api.open-meteo.com/v1/forecast`), plus the Open-Meteo Geocoding API (`geocoding-api.open-meteo.com/v1/search`) for manual city entry |
| Consumer | Our Flask API (`app/api/weather.py`). **The browser never calls Open-Meteo directly.** We proxy it |
| WHAT | `latitude`/`longitude` in → `current.temperature_2m`, `current.weather_code`, `current.precipitation`, `current.wind_speed_10m` out (mapping in Section 7.2) |
| HOW | HTTPS GET, JSON, no API key, 5-second timeout |
| WHEN | Real-time on dashboard/roulette load. Cache per rounded coordinate for 10 minutes (Section 11) |
| Integration level | L2 |

Optional alternate provider: OpenWeatherMap (`WEATHER_API_PROVIDER=openweathermap` + `WEATHER_API_KEY`). The key stays on the server. Open-Meteo is the default and the one we defend.

### 2.4 Middleware

"Middleware" means two related things in this project. Be ready to explain both.

**(a) Integration middleware — the hub (the course meaning).** fittr uses a **middleware / hub-and-spoke architecture, not point-to-point**:

- The **Flask API is the central hub.** The browser talks only to it. The hub talks to Google, to Open-Meteo, to Postgres, to object storage, and to the worker queue. Adding a new external service means one new connection at the hub, and no change to the frontend.
- **Redis + Celery is message-oriented middleware.** The API publishes a "process this garment" message to a queue, and the CV worker consumes it. The API and the worker never call each other directly. That makes them **loosely coupled**, and upload is **asynchronous** (the caller hands off the message and continues).

If the frontend called Google, Open-Meteo, the database and the worker directly, we would have point-to-point integration. With n = 5 systems that is up to n(n−1)/2 = 10 connections, and every change ripples. With a hub, each system has one connection.

**(b) HTTP request middleware — the pipeline inside the hub.** Every request passes through a fixed chain before and after the handler (`backend/app/core/middleware.py`, `backend/app/__init__.py`):

| # | Layer | Job | Where |
|---|---|---|---|
| 1 | CORS | Only the frontend origin may call the API | `__init__.py` (`flask_cors`) |
| 2 | Rate limiter | Per-user/IP limits: a per-user default on every signed-in route (`RATELIMIT_DEFAULT`, 300/minute), tighter on auth, uploads, `/generate`, `/score` and feedback. The IP is the connecting address, or behind proxies we run the entry the nearest one appended (`TRUSTED_PROXY_HOPS`, werkzeug `ProxyFix`); a visitor's own `X-Forwarded-For` is never trusted | `@rate_limit` |
| 3 | JWT auth | Validate the bearer token and attach `g.user_id`. Applies to all `/api/*` except `/api/auth/*` and `/api/health` | `@jwt_required` |
| 4 | Request validation | Pydantic schema check before the handler runs | `@validate_request(Schema)` |
| 5 | File upload guard | Sniff the real image type (not the extension), cap the size, check dimensions | `validate_image_upload()`; the capture frame guard in `api/capture.py::_read_frame()` |
| 6 | Async job dispatcher | Hand CV and preference-vector work to the queue (Celery when `USE_CELERY`, else a local thread pool); never run it on a request thread | `tasks/dispatch.py::dispatch()`, via `dispatch_cv_pipeline()` and `dispatch_preference_update()` |
| 7 | Error handler | Uniform JSON error shape; no stack traces in responses | `register_error_handlers()` |
| 8 | Audit log | Structured log line for auth events and item mutations | `audit_log()` |

---

## 3. Locked scope decisions

These were decided by the team. Treat them as fixed unless the team agrees to change them.

1. **Auth is Google-only.** No register, login, forgot-password or reset-password endpoints or screens, and no password column in use. `/account` lets the user revoke the Google connection, which deletes the account or forces re-auth. It must never leave a silently broken session.
2. **CV auto-tagging is fully automatic.** Tags are committed with no review gate. Low-confidence results get `needs_review = true`, shown as a small dot on the wardrobe card. The user can correct tags any time with `PATCH /api/items/<id>`.
3. **The recommendation engine must be real, not mocked.** It is a **rule-based re-ranker on top of pgvector similarity**: weather filter → pgvector candidate search → color-theory scoring → preference-vector re-rank (Section 8). A trained ML ranking model is **out of scope**. To "improve" the engine, add more detailed color-theory and weighting rules, not a training pipeline.
4. **CV models:** SAM2 (segmentation; `facebook/sam2.1-hiera-tiny` via Hugging Face `transformers`, box-prompted) and OpenFashionCLIP (512-dimension embedding + zero-shot classification; open_clip ViT-B-32 with the aimagelab weights, CC BY-NC 4.0) run in the Celery worker, on CUDA if available, else CPU (Phase 4). `CV_BACKEND=auto` (default) falls back to a **labelled heuristic stand-in** when the models can't run: such items get `cv_backend = "heuristic"` and `needs_review = true`, and the job says "heuristic stand-in". Never claim the models ran on an item they didn't tag: `GET /api/health` → `cv` says which backend is active and why. Design: `openspec/changes/archive/2026-12-06-real-cv-models/`.
5. **Design direction: "Thrift Zine"** (chosen 2026-12-06; replaces the earlier earthy minimalist direction). A 90s photocopied-zine look with lots of texture, plus a **head-to-toe outfit visualizer**.
   - **Colors:** paper `#EEE6D3` base, light paper `#F7F2E6`, card `#FFFDF7`, ink `#1C1A17` text, muted ink `#5E574D`. Tomato `#D9432B` for fills, large type and stamps only. Buttons with white text use `#C23A24` (5.3:1). Small tomato text uses `#A8321E`. Accents: mustard `#E8B53A`, cobalt `#2747C9`. Guide-pass green `#8FE3A1` is for the capture camera only.
   - **Type:** Anton (display, all caps), Space Mono (UI and body), Instrument Serif italic (captions and notes).
   - **Shape:** square corners, 2px ink borders, dashed dividers. Main buttons get a hard `4px 4px 0` ink offset shadow. **No blurred drop shadows.** Stickers and stamps tilt 3° at most.
   - **Textures (CSS or inline SVG only, no image files):** paper grain (SVG `feTurbulence` overlay with `pointer-events: none`), halftone dots, checkerboard strip, masking tape, film sprockets (camera), receipts (processing, score breakdown) and rubber stamps. Settings has a "calm mode" toggle that turns grain and tilt down.
   - **Outfit display:** always a vertical head-to-toe stack (accessory/cap → top → bottom → shoes, plus outerwear when present). It follows `outfit_items.slot`, and each piece is the item's real `processed_image_key` cut-out. Since Phase 6 it is a **flat-lay**: one scale for the whole look, each piece tucked under the one above (top hem over the waistband, trouser hem over the shoes), a jacket behind the top, and captions beside the pieces that link to them. Shorts (known from the tag or capture type, not guessed from the photo) are drawn at half the bottom row's height, hanging from the waistband; the row keeps its height, so the gap below reads as legs and every other piece stays put (team decision 2026-12-07).
   - **One hero per screen (Phase 6):** Today = the cover, Closet = the rack, Mix = the chosen scene, YOU = the library card. Everything else stays plain type and dashed rules: no extra boxes, tape or offset shadows.
   - **The daily issue (Phase 6):** Today is a zine cover (masthead, issue number, the weather as a cover line, the outfit as the cover look, the score as a stamp). Next issue asks the engine again, the old cover turns away like a page (the team's pick on 2026-12-07, over a print run and a paste-up), and the score seal stamps down.
   - **Issue reels (2026-12-08):** on Today the cover look is slot-machine reels of the user's own clothes, one per body part (`components/zine/IssueReels.js`, `lib/reels.js`). Spin turns the unlocked reels and stops them head to toe on the engine's picks within 900 ms; swipe, tap a neighbour or use ←/→ to change a piece; the lock keeps it through the next spin. A look you built gets its live score on the seal ("your mix") and Wear saves exactly that look. The page turn stays for covers without reels.
   - **Motion and sound (Phase 6):** motion is short (≤ 900 ms) and always explains something (a page arriving, a receipt printing, a stamp landing). `prefers-reduced-motion` turns every animation off; calm mode turns motion down to short fades and mutes sound. Sounds are synthesized with Web Audio in `lib/sound.js` (no audio files), quiet (gain ≤ 0.12), never play before the user's first tap, and have an on/off switch on YOU (on by default). Everything tappable sounds too (team decision 2026-12-08): a faint blip when a mouse moves onto it (never on touch) and a paper click when it is pressed; a control with its own sound (Wear, the feedback stamps, the Sounds switch) has `data-sound="own"` and skips the click (`lib/uiSound.js`, one listener in `ZineShell`). Rules live in `lib/motion.js` (`npm test`).
   - **Plain words on everything you tap (team decision 2026-12-08):** the zine look stays, but every button, tab, link and loading line says what it does: New outfit (not "Spin next issue"), Change the rest (with pieces locked), Get today's outfit, Wear this, Past outfits (not "Back issues"), Your closet (not "the rack"), Make my outfit, Trip packing planner; the new-outfit stamp reads NEW. Pure decoration that isn't tapped (the masthead, issue numbers, the library-card look) may keep the zine wording. Below, "issue", "cover" and "rack" name the design, not the labels.
   - **Newcomer tutorial (2026-12-08):** Today shows a "Getting started" checklist until it's done (a top and a bottom, today's outfit, wear one), ticked off from the closet and past outfits; until there's a top and a bottom, Today's main button is + Add a piece. The first time an outfit with reels is on Today, a 4-step tour outlines the real controls (`data-tour`: reels, lock, new, wear) with Skip / Next / Esc; Me → "Show me around again" replays it. No server state: `tourDone` / `startHidden` are browser prefs (`lib/tutorial.js`, `components/zine/StartChecklist.js`, `Tour.js`; `openspec/changes/newcomer-tutorial/`).
   - **Landing page (2026-12-08):** fills a desktop window (layout A: the cover and sign-in on the left, a looping walkthrough in a taped-on phone on the right; one column on phones). Four scenes that show the app's own screens: a phone camera whose outline turns green and shoots by itself, the processing receipt printing the real tags, Today's screen where New outfit spins the reels to a look, then the same screen where Wear this stamps YES!; all with the real cut-outs of the demo photos (`frontend/public/landing/`, made by `backend/scripts/landing_assets.py`, real models only, flagged cut-outs refused). The cover lines jump to their scene. Pause / play, pauses off screen; reduced motion shows a still strip, calm mode plays it with short moves and no tilt; the walkthrough is silent. The app screens keep their phone column; on a computer (768 px and up) it becomes a taped-down sheet on a cutting-mat desk, with the page's name in faint outline letters down the left margin and a colophon and barcode down the right (1024 px and up; decoration only, in `ZineShell`; phones and the landing are unchanged). Design: `openspec/changes/landing-desktop/`.
   - **Nav and hover (2026-12-08):** the bottom nav is icon tabs (Streamline Atlas Line, inlined in `components/zine/Icon.js` with every other icon; the one drawn for us is the Past outfits clock); a label slides out on hover or focus, and the current tab always shows its label. Icons elsewhere always come with their words: Today's shortcuts are icon tiles with the label underneath (Your closet carries a badge with the count to check), every row on YOU has a leading icon in three groups (Settings, More, Account), and Plan's Trip packing planner is an ink button with a suitcase. Anything tappable lifts on hover (the hard shadow grows, never a blur) and presses flat; rows and text links get a mustard highlighter. Hover styles only apply on devices that can hover.
   - **Rules kept from before:** 4.5:1 text contrast, touch targets at least 44px, and color is never the only signal.
   - **Built in Phase 4c.** Every page sits in `components/zine/ZineShell.js` (paper, grain, checker strip, bottom nav TODAY · CLOSET · + ADD · PLAN · ME; the routes are unchanged). The outfit board is `components/zine/OutfitStack.js`; the score receipt and stamps are `components/zine/Stamps.js`; pure display helpers are `lib/zine.js` (`npm test`). °F, calm mode and capture buzz are browser display preferences (`lib/prefs.js`, localStorage); the API and the engine always work in °C. Where the canvas tilts a stamp more than 3°, the 3° rule wins.
   - Tokens live in `frontend/tailwind.config.js` (the earthy tokens are gone). Screen designs: the "fittr: 3 design directions" canvas, page "Thrift Zine · full suite" (12 mobile screens; ask Johnfranz for access).

---

## 4. Architecture

```
                        ┌──────────────────────────┐
  Browser (Next.js) ───►│  fittr REST API (Flask)  │  ◄── INTERNAL API + HUB (middleware)
     JWT bearer         │  CORS → rate limit → JWT │
                        │  → validate → handler    │
                        └──┬───────┬───────┬───────┘
          HTTPS (OAuth)    │       │       │  HTTPS GET (proxied)
   ┌───────────────────────┘       │       └────────────────────────┐
   ▼                               │                                ▼
 Google Identity             ┌─────┴──────┐                    Open-Meteo
 (EXTERNAL API #1)           │            │                    (EXTERNAL API #2)
                             ▼            ▼
                   Postgres + pgvector   Redis queue ──► Celery CV worker
                   (system of record)    (message        SAM2 → OpenFashionCLIP
                                          middleware)         │
                   S3 / MinIO  ◄──────────────────────────────┘
                   (garment images, signed URLs only)
```

Each box runs as its own container (`docker-compose.yml`): `db`, `redis`, `minio`, `backend`, `celery-worker`, `frontend`. Services talk over standard protocols (HTTP, the Redis protocol, SQL). That gives a **service-oriented** layout that is easy to scale or replace one piece at a time.

**Dev fallback (no Docker):** SQLite instead of Postgres, a local thread pool instead of Celery, and local disk with HMAC-signed URLs instead of S3. The fallback must behave the same as the real stack from the API consumer's point of view (the same **contract**).

**Live deployment (team decision 2026-12-08):** https://fittr.dcism.org runs this fallback mode on the DCISM web server (Custom app hosting, no Docker, no Redis; its Postgres has no pgvector yet). Next.js listens on the subdomain's port and proxies `/api` to gunicorn on a private port; `deploy/dcism/fittr.sh` installs, runs and keeps it alive, and `docs/DEPLOY.md` is the step-by-step guide. The Docker stack stays the full version (Postgres + pgvector, Redis + Celery, MinIO).

### Source of truth (one system owns each fact)

| Fact | Owner (system of record) | Others get it how |
|---|---|---|
| Who the user is (identity) | Google (`sub` claim) | Copied into `users.google_id` at sign-in |
| Profile, style prefs, sizes | fittr `users` table | Internal API |
| Garments, tags, embeddings | fittr `items` table | Internal API |
| Garment image bytes | Object storage (S3/MinIO) | Time-limited signed URL |
| Current weather | Open-Meteo | Proxied + cached by the hub; never stored as truth |
| Outfits and feedback | fittr `outfits`, `outfit_feedback` | Internal API |

---

## 5. Data model (target)

Current tables are marked ✅. Tables still to build are marked 🔲.

| Table | Key columns | Status |
|---|---|---|
| `users` | `id`, `google_id` (unique), `email` (unique), `name`, `avatar_url`, `body_type`, `style_preference`, `sizes` (JSON), `onboarding_completed`, `home_location` (JSON: saved weather city `{name, country, admin1, latitude, longitude}`) | ✅ (`password_hash` removed, Phase 1; `home_location` added, Phase 2) |
| `items` | `id`, `user_id`, `name`, `category` ∈ {upperwear, lowerwear, footwear, outerwear, accessories}, `subcategory`, `color`, `secondary_color`, `style_tags`, `season`, `weather_suitability` {min_temp, max_temp, rain_safe}, `raw_image_key`, `processed_image_key`, `embedding` vector(512), `needs_review`, `cv_backend` ∈ {sam2+openfashionclip, heuristic} (NULL = heuristic), `capture_type` (guided capture type, NULL = plain upload), `status` ∈ {processing, ready, failed}, `wear_count`, `last_worn_at` | ✅ (`cv_backend` added, Phase 4; `capture_type` added, Phase 4b; `status` real since Phase 7: only `ready` pieces are dressed, and old rows get one on startup) |
| `async_jobs` | `id`, `user_id`, `item_id`, `status` ∈ {queued, processing, completed, failed}, `progress`, `current_step`, `error_message` | ✅ |
| `outfits` | `id`, `user_id`, `custom_name` (the user's own name, NULL = describe it by its pieces), `score`, `metrics` (JSON: the score breakdown, for the score receipt), `weather_context` (JSON), `occasion`, `status`, `is_favorite`, `created_at` | ✅ (`score` added, Phase 3; `metrics` added, Phase 4c; `custom_name` added 2026-12-09) |
| `outfit_items` | `outfit_id`, `item_id`, `slot` ∈ {top, bottom, footwear, outerwear, accessory} | ✅ replaced the `outfits.item_ids` JSON list (Phase 3; old rows copied on startup) |
| `outfit_feedback` | `id`, `outfit_id`, `user_id`, `action` ∈ {accept, reject, worn}, `created_at` | ✅ an append-only log, unique per (`outfit_id`, `action`); `outfits.status` keeps only the latest |
| `user_preference_vector` | `user_id` (PK), `vector` vector(512), `cv_backend` (the vector space it lives in), `updated_at` | ✅ (no row = cold start). Vectors from different backends are never compared: other-space items rank after comparable ones and score a neutral 0.5 similarity |
| `capsules` | multi-day packing plans; each day has its own occasion (casual, travel = Transit, work, formal) and is dressed for it by the rules in `app/services/occasion.py`, which only the trip planner uses | ✅ (extra feature, not part of the core defense) |

**Ownership rule (IDOR):** every query on `items`, `outfits`, `async_jobs` and `capsules` filters by **both** `id` **and** `user_id = g.user_id`. A valid JWT alone is never enough.

---

## 6. Internal API contract

Base URL: `/api`. Content type `application/json` unless stated. A published contract must not change silently. Adding optional fields is fine. Renaming or removing a field means updating the frontend in the **same PR**.

### Auth (`/api/auth`) — public
| Method | Path | Contract |
|---|---|---|
| GET | `/google` | → `{authorization_url, state}`. `state` is an HMAC-signed anti-CSRF token valid for 10 minutes, tied to the browser that asked for it by an httpOnly `oauth_nonce` cookie (login CSRF) |
| GET/POST | `/google/callback` | `code`, `state` → verify state, exchange code, **verify the ID token signature + `aud` + `iss` + `exp` + `email_verified`**, upsert the user → `{access_token, user}` + refresh cookie |
| POST | `/refresh` | refresh cookie → new access token (rotate the refresh token) |
| POST | `/logout` | revoke refresh (bumps `users.token_version`, so every refresh token issued before it stops working), clear cookie |

### Users (`/api/users`) — JWT
| Method | Path | Contract |
|---|---|---|
| GET / PATCH | `/me` | profile read / partial update |
| POST | `/me/onboarding` | `{body_type, style_preference, sizes}` → sets `onboarding_completed = true` |
| DELETE | `/me` | cascade-deletes items, outfits, jobs and storage objects |

### Wardrobe (`/api/items`) — JWT
| Method | Path | Contract |
|---|---|---|
| POST | `` | multipart `file` (+ optional `capture_type`, `capture_checks`) → **`202`** `{job_id, item_id, status: "queued"}`. The item row exists immediately with `status = processing`. `capture_type` (one of the 10.1 keys: top, jacket, pants, shorts, skirt, shoes, socks, cap) fixes the category and limits the subcategory to that type's family (10.1). `capture_checks` is a JSON object `{light, steady, background, in_frame, fills, type}` of true / false / null (null = not checked). Any `false`, or a guided upload with no checks (gallery fallback), sets `needs_review`. Bad type or checks → `400 VALIDATION_ERROR`. Without `capture_type` the upload is unchanged. Without a `name`, the item is named from its tags once tagged (7.3). A closet already at `MAX_ITEMS_PER_USER` (default 300) → `409 CLOSET_FULL`. Storage down → `503 STORAGE_UNAVAILABLE`, and nothing is saved |
| GET | `/jobs/<job_id>` | → `{status, progress, current_step, item?}` (poll every ~1.5s until `completed`/`failed`). A job nobody has touched for `JOB_STALE_MINUTES` (15; worker down, or the API restarted mid-job) is failed with a reason when polled, and its item too; a late finish still completes it |
| GET | `` | `?category=&color=&needs_review=` → `{items, count}` |
| GET / PATCH / DELETE | `/<id>` | detail / correct tags / delete (also purges the embedding and the storage objects) |
| GET | `/media/<key>?expires=&sig=` | serves an image only with a valid, unexpired HMAC signature, in every storage mode (the API reads the bytes from MinIO/S3 or local disk; the browser never gets a direct storage link) |

### Capture (`/api/capture`) — JWT
| Method | Path | Contract |
|---|---|---|
| POST | `/check` | multipart `frame` (JPEG, ≤ 224 px on the long side, ≤ 60 KB) + `type` → `{type, match: bool, confidence, top_label}` in < 500 ms. Nothing is stored. Rate-limited to 2/s per user. `503 CHECK_UNAVAILABLE` at once (never a blocked request) when the stand-in is active or the models are still loading; the camera then shows check 6 as "not checked" |

### Outfits (`/api/outfits`) — JWT
| Method | Path | Contract |
|---|---|---|
| POST | `/generate` | `{occasion?, lat?, lon?, locked?}` → `201` `{outfit: {id, items[], score, metrics, weather_context}, reels}`. `locked` (issue reels) is `{slot: item_id \| null}`: a locked piece is kept, `null` keeps an optional slot empty (locking every slot saves exactly that look); an id that isn't yours → `404`, a piece in the wrong slot → `400`. `reels` is `{slot: [item_id, ...]}`, every piece you own for that slot, best swap first (section 8). The server fetches the weather itself through the weather service, so the client cannot send fake weather (a `weather` field in the body is ignored). Location: `lat`/`lon` if given, else the saved city, else `400 LOCATION_REQUIRED`; weather down with nothing cached → `502` |
| POST | `/score` | `{items: {slot: item_id}, lat?, lon?}` → `{score, metrics}` for a look built on the reels. Read only (nothing is written), same formula and breakdown as `/generate`; same ownership and slot checks, and a piece that isn't `ready` yet → `400` |
| GET | `/<id>` | outfit with resolved item cards and its score breakdown `metrics` (also in `/history` and `/favorites`; `null` on outfits from before Phase 4c) |
| PATCH | `/<id>` | `{custom_name}` → the outfit, renamed (trimmed, ≤ 60 characters; blank or `null` clears it). Same owner check (`404` if not yours) |
| POST | `/<id>/feedback` | `{action: "accept" \| "reject" \| "worn"}` → append to `outfit_feedback` and enqueue the async preference-vector update. **Idempotent per (outfit, action)**: a retried request must not double-count `wear_count` (a repeat returns `200` with `duplicate: true` and changes nothing) |
| GET / POST | `/favorites` | list / toggle |
| GET | `/history` | last 50 outfits |

### Weather (`/api/weather`) — JWT
| Method | Path | Contract |
|---|---|---|
| GET | `?lat=&lon=` | → normalized `WeatherContext` (Section 7.2) |
| GET | `/geocode?q=` | → `[{name, country, admin1, latitude, longitude}]` for the manual-city fallback in `/settings` |

### Status codes we use
`200` OK · `201` created · `202` accepted (async) · `400` validation · `401` no/expired token · `403` CSRF/forbidden · `404` not found or not yours · `409` conflict (closet full) · `413` too large · `415` wrong media type · `429` rate limited · `502` upstream (Google/Open-Meteo) failed · `503` a dependency of ours is down (storage, the capture check's models) · `500` unhandled.

---

## 7. Data mapping specifications

Data mapping is **a specification linking source fields to target fields, written before implementation.** Each external integration has one. A transformation is either **structural** (it changes the shape, e.g. flattening a nested object) or **value** (it changes the content, e.g. reformatting, a lookup, or a default).

### 7.1 Google ID token claims → `users`

| Source field | Target field | Rule | Type | Notes |
|---|---|---|---|---|
| `sub` | `users.google_id` | Rename | value | **Key strategy:** the stable unique identity. Match on this first |
| `email` | `users.email` | Trim + lowercase | value | Match on email only to link a pre-existing row |
| `email_verified` | — | Filter: reject sign-in if `false` | validation | Prevents account takeover via unverified emails |
| `name` | `users.name` | Copy; default to the email's local part if missing | value | |
| `picture` | `users.avatar_url` | Copy **only if empty** | value | **Conflict rule:** a user-edited avatar wins over Google |
| `aud`, `iss`, `exp` | — | Validate: `aud == GOOGLE_CLIENT_ID`, `iss ∈ {accounts.google.com, https://accounts.google.com}`, `exp > now` | validation | Never trust profile data passed by the client |
| (none) | `users.onboarding_completed` | Default `false` on first insert | value | Sends a new user to `/onboarding` |

### 7.2 Open-Meteo `current` → fittr `WeatherContext`

| Source field | Target field | Rule | Type | Notes |
|---|---|---|---|---|
| `current.{...}` (nested) | top-level fields | Flatten the nested object | **structural** | Same idea as `address.city → address_city` |
| `current.temperature_2m` | `temperature` | Round to 1 decimal | value | °C |
| `current.weather_code` | `condition` | Translate code via lookup (WMO) | value | 0 Clear · 1–2 Partly Cloudy · 3 Overcast · 45/48 **Fog** · 51–57 Drizzle · 61–67, 80–82 Rain · 71–77, 85–86 Snow · 95–99 Thunderstorm · else Fair |
| `current.precipitation` | `precipitation_mm` | Copy | value | |
| `precipitation_mm`, `condition` | `is_raining` | Derive: `> 0.1 mm` or condition ∈ {Drizzle, Rain, Snow, Thunderstorm} | value | The engine reads **this**, not a guessed probability |
| `current.wind_speed_10m` | `wind_speed_kmh` | Round to 1 decimal | value | km/h is the Open-Meteo default |
| (derived) | `advice` | Rule table on temperature, rain and wind | value | Display only |
| request `lat`/`lon` | `location` | Geocode name if known, else "Current location" | value | |
| (upstream timeout/5xx) | whole object | Apply default: last cached value, else `502` | — | Never invent fake weather silently |

`WeatherContext` is the **one** shape used by `/api/weather`, `/api/outfits/generate` and the engine. Field names must match end to end: the engine decides rain from `is_raining`. It is defined once in `backend/app/schemas/weather.py` and also carries `description`, `latitude`, `longitude`, `fetched_at`, `is_stale` (true only when serving the last-known reading after a provider failure) and `source`. Location priority everywhere: request coordinates, then the saved `users.home_location`, then `400 LOCATION_REQUIRED`; never a default city.

### 7.3 CV pipeline output → `items`

| Source (worker output) | Target field | Rule | Type |
|---|---|---|---|
| SAM2 mask + raw image | `processed_image_key` | Box prompt from the plain-background estimate; keep the mask with the best predicted IoU; clean it (close gaps, fill enclosed holes, drop specks); apply, crop, save a transparent PNG to `processed/<user>/<item>.png`. A mask under 5% or over 98% of the photo, or one covering more than 60% of the photo's outer 2% edge band (it swallowed the background), is unreliable: use the plain-background mask and set `needs_review` | structural |
| Dominant RGB (k-means, k = 3, on masked pixels) | `color` / `secondary_color` | Biggest / second-biggest cluster → nearest named color in the fashion palette by CIELAB distance (lookup). A near-neutral (Lab chroma < 10) may only be named black, gray, white or cream | value |
| OpenFashionCLIP zero-shot label | `category`, `subcategory` | About 25 labels (`app/cv/classify.py`) → the category with the most probability mass, and the best label inside it. A category hint from the upload (or `capture_type`) fixes the category and limits the subcategory to it | value |
| OpenFashionCLIP confidence (probability mass of the chosen category) | `needs_review` | `true` if confidence < 0.55 | value |
| OpenFashionCLIP zero-shot vs the onboarding styles | `style_tags` | Top 2 of minimalist, casual, smart-casual, streetwear, classic, vintage | value |
| OpenFashionCLIP image embedding | `embedding` | L2-normalize, store as vector(512) | value |
| Category + subcategory | `weather_suitability` | Lookup table `app/cv/weather_lookup.py` (e.g. outerwear/jacket: min 0 / max 18 °C). Re-derived when a user corrects the category or subcategory | value |
| Color + subcategory (else the category's plain word) | `name` | Only when the name is still a placeholder ("New Garment" or a bare capture label): "Navy jeans". `PATCH` re-derives it when the tags change and the name is still automatic; a typed name is never replaced. A startup backfill renames old placeholders once (`app/cv/naming.py`) | value |
| Which backend ran | `cv_backend` | `sam2+openfashionclip` or `heuristic` | value |
| Pipeline finished | `status` | `ready`, or `failed` + `async_jobs.error_message` | value |

---

## 8. Recommendation engine (exact algorithm)

`POST /api/outfits/generate`:

1. **Weather filter.** Get the `WeatherContext`. Only `ready` items take part (a piece still processing, or one that failed, has no cut-out or embedding). Keep the items whose `weather_suitability` contains the temperature, and drop items with `rain_safe = false` when `is_raining`. Require an outerwear slot below 14 °C if the user owns any; leave outerwear out above 26 °C. If the filter empties a required slot, use everything the user owns for it and list it in `relaxed_slots` (never silently). **Socks never replace shoes** (team decision 2026-12-07): socks are filed under footwear (10.1), but if the user owns any shoes, only shoes are footwear candidates, before this filter, so a relaxed footwear slot also falls back to shoes. Socks are picked only when the user owns no shoes. The capsule planner follows the same rule.
2. **Candidate search (pgvector).** For each slot (top, bottom, footwear, optional outerwear/accessory), run an ANN query with cosine distance (`<=>`) against the user's `preference_vector`, filtered by `user_id`, slot and step 1. Take the top K = 8 per slot. Cold start (no preference vector yet): use the mean embedding of the user's items, with the onboarding style as a tiebreak.
3. **Score combinations.** For each combination (capped at 8×8×8):
   `score = 0.40·color_harmony + 0.30·weather_fit + 0.30·preference_similarity − rejected_pair_penalty − recent_penalty`
   - `color_harmony`: monochrome / tonal family / complementary / split-complementary / triadic / neutral-balance rules (`app/services/ai_engine.py`).
   - `preference_similarity`: mean cosine similarity of the items to `preference_vector`.
   - `rejected_pair_penalty`: from `outfit_feedback` rejects. It decays with a 30-day half-life.
   - `recent_penalty` (team decision 2026-12-06): 0.30 × the overlap (Jaccard) with each outfit generated in the last 24 h, halving every 6 h; the largest one counts. Pressing Mix again gives the next-best outfit, with no randomness.
   - Basis and limits of these rules, with references: `openspec/changes/archive/2026-12-06-recommender-to-spec/design.md`.
4. **Return** the best combination with its `score` and score breakdown. Write `outfits` + `outfit_items`.
5. **Issue reels (2026-12-08).** `locked` pieces skip steps 1-2: each is the only candidate for its slot (the user's choice wins over the weather filter, and it still scores its weather fit); a locked outerwear or accessory is always worn, a `null` lock keeps that slot empty. The response's `reels` rank, for each slot in the look, every piece the user owns by the score the look gets with that piece swapped in (shoes over socks as in step 1), so the next piece on a reel is the next-best swap. A look the user built (`/score`, or a save with every slot locked) skips `recent_penalty`: that rule only stops Mix repeating itself.

`POST /api/outfits/<id>/feedback`:

1. Append to `outfit_feedback` (synchronous, fast).
2. **Asynchronously** (a Celery task, never inline) update `preference_vector`: a weighted running average of the embeddings of accepted/worn items (accept = 1.0, worn = 1.5). A reject feeds only the pair penalty, never the vector.

---

## 9. Garment ingestion as an ETL pipeline

The upload flow is a small **ETL** pipeline, run as **real-time / streaming processing** (one event per upload, not a nightly batch):

| Stage | What happens | Code |
|---|---|---|
| **Extract** | Validate the upload, store the **raw image unchanged** in object storage, create the `items` row (`status = processing`) and the `async_jobs` row, return `202` | `api/items.py::upload_item` |
| **Transform** | Worker: segment (SAM2) → color quantization → classify + embed (OpenFashionCLIP) → derive `needs_review` and `weather_suitability` | `tasks/cv_pipeline.py` |
| **Load** | Write the processed PNG to storage, update the `items` row with the tags and embedding, set the job to `completed` (or `failed` with a reason) | `tasks/cv_pipeline.py` |

Failure rule: any unhandled worker error sets the job to `failed` with a readable message. There must be no silent partial loads. The raw image is kept, so the job can be retried.

---

## 10. Guided capture (camera with green-light guides)

**Why:** the CV pipeline is only as good as its input. Guided capture is **validation at the Extract stage**: it rejects bad data at the source instead of cleaning it up after it's loaded. Bad photos (dark, blurry, busy background, cut-off, wrong item) are the main reason auto-tagging gets things wrong.

**Flow:** `/wardrobe/upload` → pick a type → live camera with an outline for that type → each check that passes turns one part of the outline green → all green for 0.8 s → auto-capture → the normal upload (`POST /api/items`). The design reference is the Thrift Zine suite, screens 06–08 (pick type, live guide, processing receipt). The older "fittr UI Suite" spec board still documents the check thresholds.

**Built in Phase 4b.** Checks 1–5: `frontend/src/lib/capture/checks.js` (all thresholds in one `THRESHOLDS` object), outlines: `lib/capture/outlines.js`, camera loop: `hooks/useGuidedCamera.js`, screens: `components/capture/`. Check 6: `backend/app/api/capture.py` + `app/cv/capture.py`. Design: `openspec/changes/archive/2026-12-07-guided-capture/`.

### 10.1 Capture types → categories

| Capture type | `items.category` | `items.subcategory` | How to lay it (shown on the guide) | Zero-shot prompt for check 6 |
|---|---|---|---|---|
| Top | upperwear | top | Flat, front up, sleeves spread | "a photo of a shirt laid flat" |
| Jacket | outerwear | jacket | Zipped/buttoned, sleeves spread | "a photo of a jacket laid flat" |
| Pants | lowerwear | pants | Waistband at top, legs straight | "a photo of a pair of pants laid flat" |
| Shorts | lowerwear | shorts | Waistband at top, legs flat | "a photo of a pair of shorts laid flat" |
| Skirt | lowerwear | skirt | Waistband at top, hem spread | "a photo of a skirt laid flat" |
| Shoes | footwear | shoes | One shoe, side view, toe left | "a side view photo of a shoe" |
| Socks | footwear | socks | Pair side by side, heels out | "a photo of a pair of socks" |
| Cap | accessories | cap | Front view, brim toward camera | "a photo of a baseball cap" |

The `items.subcategory` column is the **default** (what the stand-in uses). The real model may refine the subcategory, but only within the capture type's family, so it never contradicts the user's choice: Top → t-shirt, shirt, polo shirt, tank top, sweater, hoodie, sweatshirt; Jacket → jacket, coat, denim jacket, blazer, raincoat; Pants → jeans, pants; Shoes → sneakers, boots, sandals, dress shoes; Shorts, Skirt, Socks and Cap stay as they are (`app/cv/capture.py`).

The model is **not trained by us**. Check 6 uses pretrained OpenFashionCLIP **zero-shot**: we compare the frame against the text prompts above and take the best match. The capture rules (outline, lighting, background) are our own product rules, not something a model learned.

### 10.2 The six checks (in order; each one makes the next one reliable)

| # | Check | Pass condition | Where it runs | Turns green |
|---|---|---|---|---|
| 1 | Good light | Mean luma 70–200 (0–255) and < 5% clipped pixels | Browser, every frame (downscaled 160×213 canvas, ~10 fps) | Viewfinder undims |
| 2 | Steady | Mean absolute luma difference < 6 between frames, held for 500 ms (frame difference only: `DeviceMotionEvent` needs a permission prompt on iOS and adds nothing) | Browser | Corner brackets |
| 3 | Plain background | Low edge density (Sobel) in the border ring outside the outline, **and** color distance between the ring median and the inner median > 40. "Inner" = the outline's central core (each polygon at 50%), so a garment that is still too small gets "move closer", not "background" | Browser | Outline part 1 |
| 4 | All in frame | The foreground mask (pixels far from the border median color, possible because check 3 passed) does not touch the frame edge | Browser | Outline part 2 |
| 5 | Fills outline | Mask covers 60–90% of the outline area; IoU(mask, outline) ≥ 0.6 | Browser | Outline part 3 |
| 6 | Right type | Selected type is the top-1 match with confidence ≥ 0.55 | Server: `POST /api/capture/check`, throttled to 1 request/s | Outline part 4 |

- **Auto-capture:** all six green for 800 ms → grab a full-resolution frame → compress (`lib/imageCompression.js`) → `POST /api/items` with `capture_type` and `capture_checks` (JSON: which checks passed). Vibrate 50 ms if supported.
- **Shutter always works.** If any check failed (or the photo came from the gallery), the server sets `needs_review = true`. Capture never blocks the user.
- **Graceful degradation:** if `/api/capture/check` times out or errors, check 6 shows gray ("not checked") and auto-capture needs only checks 1–5. If the camera is denied or unavailable (or the page is not HTTPS), fall back to the gallery picker.
- **Hint text:** always shows the first failing check's instruction (e.g. "Move closer until it fills the outline"), in an `aria-live="polite"` region.
- **Color is never the only signal:** passed parts are solid green and thicker, waiting parts are dashed white, and the checklist uses ✓ vs ● icons.
- **Camera API:** `navigator.mediaDevices.getUserMedia({video: {facingMode: "environment"}})`. Needs HTTPS (localhost is fine for development). Stop all tracks when leaving the screen.

---

## 11. Non-functional rules

- **Never block a request thread on CV or ML work.** Upload returns `202`; the preference update is async. **One deliberate exception:** `POST /api/capture/check` runs one bounded CLIP forward pass on the request thread, because section 6 requires a synchronous answer in < 500 ms (measured: GPU 20–80 ms, Docker CPU ~55 ms median). It never waits for a model load (`503` instead). The API process therefore keeps the models loaded too; gunicorn runs 1 process × 8 threads so there is one copy (~1.6 GB RAM in the `backend` container).
- **Timeouts:** Google token exchange 10s; Open-Meteo 5s. On timeout, return `502` with a readable message (or the cached weather). Never hang. Our own dependencies too (Phase 7): object storage 3 s connect / 10 s read, at most 2 attempts (`503` on upload); publishing to Redis fails in about 1 s, then uploads and feedback run in the API's thread pool and the queue is skipped for 30 s.
- **Caching:** cache weather per (lat, lon rounded to 2 decimals) for 10 minutes in Redis (in-memory in dev). This lowers latency and avoids hammering the provider.
- **Idempotency:** feedback, favorite toggle with an explicit `is_favorite`, and the delete endpoints must be safe to retry.
- **Secrets:** only from environment variables. No hard-coded fallback secrets outside local dev. `.env` is never committed.
- **Images:** private bucket; access only through signed URLs that expire in ≤ 1h.
- **Logging:** structured audit lines for sign-in, sign-out, item create/update/delete and feedback. Never log tokens or image bytes.

---

## 12. Development conventions

- **Git:** small commits, one concern each. Feature branch + PR into `main`; never commit straight to `main`. Never force-push, `reset --hard`, `filter-branch` or interactive-rebase without asking (hookify rules in `.claude/` enforce this).
- **Backend:** `cd backend && python -m venv .venv && .venv\Scripts\activate && pip install -r requirements.txt && python run.py` → http://localhost:5000
- **Frontend:** `cd frontend && npm install && npm run dev` → http://localhost:3000
- **Full stack:** `docker compose up --build`
- **Live site:** `docs/DEPLOY.md` (`deploy/dcism/fittr.sh update` on the server after a merge to `main`). Before a demo: `fittr.sh preflight --email ...` (or `flask --app run preflight` locally); `docs/DEMO.md` is the script
- **Load test:** `backend/scripts/loadtest.py` against a throwaway copy, never the live site
- **Tests:** `cd backend && pip install -r requirements-dev.txt && pytest -v`. Every new endpoint gets a test, including an IDOR test (user B gets `404` on user A's resource).
- **Spec workflow:** larger changes go through OpenSpec (`openspec/changes/<name>/` with `proposal.md`, `design.md`, `tasks.md`).
- **Don't trust the current README's claims about SAM2/OpenFashionCLIP.** The README will be rewritten once the models are real. For actual progress, see COLLABORATORS.md.
