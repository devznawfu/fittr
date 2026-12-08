# fittr — Collaborator Guide & Development Status

**Who this is for:** everyone on the fittr team, especially before the **defense and oral revalida**.
**What it covers:** (1) how the system works, explained in the terms used in IT 3206N; (2) what you must be able to answer; (3) where development stands right now.

The full technical spec is [CLAUDE.md](CLAUDE.md). This file is the readable version, plus the progress log.

> **Honesty rule for the defense:** only say a feature works if you have seen it work. If something is still a stand-in (see Section 7), say so plainly. A panel forgives "not done yet". It does not forgive a claim that falls apart under one follow-up question.

---

## 1. Team & roles

| Role | Who | Responsibility |
|---|---|---|
| Development lead | Johnfranz | All backend/frontend implementation from here on; final say on the spec |
| Initial scaffold | (teammate — commits `032db4e`, `08a77f3`) | Built the first version: project structure, upload pipeline, security middleware, all pages |
| Defense & docs | *rest of team — fill in names* | Learn Sections 2–6 of this file, prepare the demo, rehearse the Q&A in Section 6 |
| Testing | *fill in* | Click through every page before each check-in; report bugs as GitHub issues |

You do **not** need to write code to defend this project well. You **do** need to be able to explain every arrow in the diagram in Section 3.

---

## 2. fittr in 60 seconds

fittr is a digital wardrobe. You take a photo of a piece of clothing. fittr cuts out the background, works out what it is (a top? jeans? shoes?) and its color, and saves it to your closet. When you open the app, it suggests a full outfit for today. It looks at **today's weather**, whether the **colors go together**, and what you **liked or rejected before**. Sign-in is through Google only.

### The professor's requirement, checked off

| Requirement | In fittr | One-line answer for the panel |
|---|---|---|
| **1 internal API** | **fittr REST API** (Flask, `backend/app/api/`) consumed by our Next.js frontend | "Our own REST API. We define its contract: JSON endpoints, JWT auth and one standard error shape." |
| **External API #1** | **Google Identity** (OAuth 2.0 / OpenID Connect) | "Google owns user identity. We exchange an authorization code for a signed ID token and verify it on our server." |
| **External API #2** | **Open-Meteo** (weather forecast + geocoding) | "Open-Meteo owns weather data. Our server proxies it, normalizes it to one format, and feeds it into outfit generation." |
| **Middleware** | **Flask API as the integration hub** + **Redis/Celery message queue** + the **HTTP middleware chain** | "We use a hub instead of point-to-point. The browser talks only to our API, and the API talks to everything else. Slow AI work goes through a message queue." |

---

## 3. How the system works (big picture)

```
 Browser (Next.js)
      │  REST + JSON + JWT          ◄── INTERNAL API
      ▼
 ┌─────────────────────────────┐
 │  fittr API (Flask)  = HUB   │    ◄── MIDDLEWARE
 │  CORS → rate limit → JWT →  │
 │  validate → handler → log   │
 └──┬──────────┬───────┬───────┘
    │          │       │
    ▼          │       ▼
 Google        │     Open-Meteo        ◄── EXTERNAL APIs #1 and #2
 (sign-in)     │     (weather)
               ▼
  Postgres+pgvector     Redis queue ──► CV worker (Celery)
  (our database)        (message          cuts out background,
                         middleware)      tags, embeds
  S3 / MinIO  ◄─────────────────────────┘
  (photos, private)
```

### Where fittr sits on the course's models

**The four levels of integration** (same requirement, different place to integrate):

| Level | Used in fittr? | Where |
|---|---|---|
| L1 Data level | Yes, a little | Garment photos are moved into object storage, and the upload pipeline is a small ETL (Section 4.2) |
| **L2 Application / API level** | **Yes, the main one** | Frontend → our REST API; our API → Google; our API → Open-Meteo |
| L3 Business process level | Yes | The upload workflow is **orchestrated**: one component (the API) starts it, the worker runs the steps, and job state survives a restart |
| L4 Presentation level | Yes, lightly | Google sign-in gives single sign-on; the dashboard shows weather + wardrobe + outfit on one screen |

**Architectural evolution** (Siloed → Point-to-Point → Middleware → SOA/Micro):

- fittr is **not point-to-point**. The frontend never calls Google, Open-Meteo, the database or the worker directly.
- fittr is a **middleware (hub)** design, laid out **service-oriented**: frontend, API, worker, database, Redis and storage each run in their own container (`docker-compose.yml`) and talk over standard protocols.
- Why it matters: with 5 systems wired point-to-point you could need n(n−1)/2 = **10 connections**. Through a hub, each system needs **1**.

### Source of truth: one system owns each fact

| Fact | Owner |
|---|---|
| Who you are | **Google** (we copy Google's `sub` ID into our `users` table) |
| Your closet, tags, outfits, feedback | **fittr's database** |
| The actual photo bytes | **Object storage** (S3 / MinIO) |
| Today's weather | **Open-Meteo** (we cache it briefly; we never treat our copy as the truth) |

---

## 4. The four flows you must be able to walk through

The course says: **follow the data.** Every arrow is an interface someone had to build, secure, monitor and eventually change.

### 4.1 Sign-in (External API #1)

1. User clicks **Sign in with Google** → frontend calls `GET /api/auth/google`.
2. Our API returns a Google URL with a signed **`state`** token (anti-CSRF).
3. The browser goes to Google. The user picks an account. Google redirects back with a one-time **`code`**.
4. Our API (server-to-server) exchanges `code` + client secret for an **ID token** from Google.
5. Our API **verifies** the token: signature, audience = our client ID, issuer = Google, not expired, `email_verified = true`.
6. Our API **maps** the claims into a `users` row (data mapping in Section 5) and issues our own short-lived **access token** (15 min) plus a **refresh token** in an httpOnly cookie.

- *What must be mapped:* Google's `sub`/`email`/`name`/`picture` → our `users` columns.
- *What must be decided:* sync. The user is waiting, so this is real-time request/response.
- *What must be monitored:* failed token exchanges (`502`) and CSRF failures (`403`).

### 4.2 Uploading a garment (an ETL pipeline + async middleware)

0. **Guided capture (validation at the source):** the user picks a type (top, pants, shorts, skirt, shoes, socks, cap, jacket). The camera shows an outline for that type. Six checks run live: light, steady, plain background, all in frame, fills outline, right type. Each pass turns part of the outline green. All green → auto-capture. Details are in CLAUDE.md Section 10.
1. **Extract:** the photo is sent → `POST /api/items`. The middleware chain checks the token, the rate limit, the real file type and the size. The raw photo is saved **unchanged** to storage. An `items` row and an `async_jobs` row are created.
2. The API puts a message on the **Redis queue** and immediately returns **`202 Accepted` + `job_id`**. The user is **not** kept waiting.
3. **Transform:** the Celery worker picks up the message → removes the background → finds the dominant colors → classifies the category → computes a 512-number **embedding**.
4. **Load:** the worker saves the cut-out PNG, writes tags + embedding into the `items` row, and marks the job `completed` (or `failed` with a reason).
5. The frontend **polls** `GET /api/items/jobs/<job_id>` and shows "Processing…" until it is done.

- *Why async:* the AI step can take seconds. Running it inside the HTTP request would block the server. This is the **sync vs async** distinction: async means the caller hands off the message and continues.
- *Processing type:* **real-time / streaming** ETL (each upload is processed as it arrives), not batch.

### 4.3 Generating an outfit (Internal API + External API #2 together)

1. Dashboard loads → `GET /api/weather?lat=&lon=` → our API calls **Open-Meteo**, transforms the answer, and returns one clean `WeatherContext`.
2. User taps **Mix** → `POST /api/outfits/generate`.
3. Engine: **filter** by weather (no linen at 10 °C, no suede in rain) → **search** similar items with pgvector → **score** combinations on color harmony + weather fit + your taste → return the best one.
4. The outfit is saved and shown on `/roulette/result/<id>`.

### 4.4 Feedback (the learning loop)

1. User taps **Accept**, **Reject** or **Worn** → `POST /api/outfits/<id>/feedback`.
2. The API records it right away (fast, sync).
3. A **background task** updates your "taste vector": a running average of the items you accepted or wore. Rejects make that *pair* of items less likely next time.
4. This is **not** a trained AI model. It is a **rule-based re-ranker on top of vector similarity**. That was a deliberate scope decision (a trained model is too much for the timeline).

---

## 5. Data mapping, the way the course teaches it

Data mapping is **a specification linking source fields to target fields, written before implementation.** The full tables are in CLAUDE.md Section 7. Learn these two well.

### Open-Meteo → fittr (External API #2)

| Source field | Target field | Rule | Structural or value? |
|---|---|---|---|
| `current { ... }` (nested object) | flat top-level fields | Flatten | **Structural** |
| `current.temperature_2m` | `temperature` | Round to 1 decimal | Value |
| `current.weather_code` (e.g. `61`) | `condition` (e.g. `"Rain"`) | **Translate code via lookup** | Value |
| `current.precipitation` | `precipitation_mm` | Copy | Value |
| `precipitation_mm` + `condition` | `is_raining` | Derive (> 0.1 mm or rainy code) | Value |
| `current.wind_speed_10m` | `wind_speed_kmh` | Round | Value |
| *(upstream down)* | whole object | Use the cached value, else return an error | Default rule |

### Google ID token → `users` (External API #1)

| Source | Target | Rule | Notes |
|---|---|---|---|
| `sub` | `google_id` | Rename | **Key strategy:** how we recognize the same person every time |
| `email` | `email` | Trim + lowercase | Value transformation |
| `email_verified` | — | Reject if `false` | Validation |
| `name` | `name` | Copy; default to the email prefix if missing | Apply default |
| `picture` | `avatar_url` | Copy only if empty | **Conflict rule:** the user's own choice wins |

### A real mapping bug we found (good example for the panel)

The weather endpoint returns **`precipitation_mm`**, but the roulette page sends **`rain_probability`** to the outfit generator, and that field doesn't exist in the Open-Meteo response. So the generator always receives `rain_probability = 0`. This is the course's classic failure: **field names that don't match across a boundary, silently losing data.** **Fixed in Phase 2:** there is now one shared `WeatherContext` contract used end to end (`backend/app/schemas/weather.py`). The engine reads `is_raining`, and the server fetches the weather itself, so the browser can't send the wrong fields (or fake weather) at all.

---

## 6. Defense & oral revalida Q&A

Practise answering these out loud in 2–3 sentences each.

**Requirement questions**

- **What is your internal API?** Our Flask REST API under `/api`, consumed by our Next.js frontend. We own both sides, so we define and control the contract: endpoints, JSON fields and error format.
- **What are your two external APIs, and why those?** Google Identity, because it owns user identity and lets us avoid storing passwords at all. Open-Meteo, because outfits must depend on the weather, and it's free with no API key.
- **Where is the middleware?** Two answers. Architecturally, our API is the **hub** between the browser and every other system, and Redis + Celery is **message-oriented middleware** between the API and the AI worker. Inside the API, every request passes a **middleware chain**: CORS → rate limit → JWT check → validation → handler → error handler → audit log.

**Integration concepts, applied to fittr**

- **Point-to-point or middleware?** Middleware (hub). The browser has exactly one connection, to our API. A new service later means one new connection at the hub and no frontend change.
- **Give an example of sync vs async.** Sync: sign-in, where the user waits for the answer. Async: garment upload, which returns `202` and a `job_id` immediately while the worker processes in the background.
- **What is coupling here?** The frontend depends on our API's **contract**, not on our database schema or on Google's response format. We could switch weather providers without touching the frontend. That's **loose coupling**.
- **What is the contract of your API?** The published endpoints, fields, types and errors. Every error looks like `{"error": {"code", "message"}}`. Breaking it silently would break the frontend.
- **What is the payload in your upload call?** The image file in a multipart body. The envelope is the HTTP headers, including the JWT.
- **Where does idempotency matter?** Feedback: if the network retries "Worn", the item's wear count must not go up twice. Deletes are also safe to repeat.
- **Latency vs throughput?** Weather is cached for 10 minutes to cut latency. The CV queue protects throughput, because many uploads can wait in line without slowing the API.
- **What's your source of truth?** Google for identity, our database for wardrobe and outfits, object storage for photos, Open-Meteo for weather.
- **Where is ETL in your system?** Upload: **Extract** (save the raw photo) → **Transform** (cut out, color, classify, embed) → **Load** (write tags + embedding to the database). It is real-time/streaming, not batch.
- **Structural vs value transformation, with an example?** Structural: flattening Open-Meteo's nested `current` object into top-level fields. Value: translating weather code `61` into `"Rain"` through a lookup.
- **Why JSON and not XML or CSV?** JSON is the standard for REST APIs, is lightweight, and supports nesting (an outfit contains a list of items). CSV is flat with no types. XML is heavier and mostly used for SOAP/legacy systems. Both our external APIs already speak JSON.

**Security questions**

- **Why not call Open-Meteo or Google straight from the browser?** It would turn the frontend into point-to-point integration, and the Google client secret (or any weather key) would be exposed. The server keeps secrets and normalizes data.
- **How do you stop user A from seeing user B's closet?** Every query filters by both the item ID **and** the logged-in user's ID (IDOR protection). Another user's item returns `404`, as if it doesn't exist.
- **Why are photos not public?** Wardrobes are personal data. Images sit in a private bucket and are served only through signed links that expire.
- **Where are tokens stored?** A short-lived access token is kept in memory/session storage. The refresh token is in an **httpOnly** cookie that JavaScript can't read, which protects it against XSS theft.

- **Why does the camera have green-light guides?** It's data validation at the **Extract** stage of our ETL. Garbage in, garbage out: checking light, focus, background and framing *before* the photo is taken makes the tagging far more accurate than trying to fix bad photos later. Five checks are cheap pixel math in the browser. Only the "right type" check calls our server, about once a second.
- **Did you train an AI to recognize shorts, skirts and caps?** No. We use a pretrained fashion model **zero-shot**: it compares the photo to text descriptions like "a photo of a skirt laid flat". The outline and lighting rules are our own product rules.

**"Is it real?" questions — answer honestly, using Section 7**

- **Is your recommender backed by research?** Partly, and say which part. The structure is standard: a content-based recommender with a Rocchio-style taste vector (an average of what you liked), feedback that fades over time, and a penalty for repeating recent suggestions (the same idea as diversity re-ranking). The color rules are established design convention, but experiments show they predict people's preferences only weakly. The weights (0.40 / 0.30 / 0.30) and cutoffs (14 °C, 26 °C) are our own hand-set choices. Full references and limits: `openspec/changes/archive/2026-12-06-recommender-to-spec/design.md`, section "Basis and limits".
- **Does the taste vector actually learn anything?** Yes, since Phase 4. It averages the OpenFashionCLIP embeddings of what you accepted or wore, and those embeddings capture what a garment looks like (in our tests, sneakers and boots sit closer to each other than to jeans). If a garment was tagged by the stand-in, its vector is never mixed with the OpenFashionCLIP ones.

- **Is the AI real?** Yes, the garment recognition is: **SAM2** (Meta) cuts the garment out of the photo, **OpenFashionCLIP** (a CLIP model fine-tuned on fashion data, ICIAP 2023) names it zero-shot and turns it into a 512-number vector. Both are pretrained; we did not train them. The recommendation engine is **rule-based by design** (color theory + weather + vector similarity). **Before the demo, open `/api/health`**: `"cv": {"active": "sam2+openfashionclip"}` means the models are running. If it says `heuristic`, the models didn't load (the `reason` says why), uploads still work with a simple stand-in, and each such garment gets the review dot and says so on its page. Then say so honestly.
- **How fast is it?** About 0.3 s per garment on a laptop GPU (RTX 4050), about 1.5 s on CPU (the Docker worker). Uploads are asynchronous, so the user never waits on it.
- **How does it know it's a skirt?** It compares the photo with about 25 text descriptions ("a photo of a pair of shorts", ...) and picks the closest. If it isn't at least 55% sure of the category, the garment gets the review dot. If you choose the category when uploading, it only picks the type within that category.
- **How does the camera know the photo is good?** Six checks, in order, each making the next one reliable: enough light, phone held still, a plain background around the outline, nothing cut off by the frame edge, the garment filling the outline, and the right type. The first five are our own rules, computed in the browser on a small 160×213 copy of each frame (about 10 per second). The sixth asks the server, which runs OpenFashionCLIP zero-shot against 8 prompts like "a photo of a jacket laid flat". This is **validation at the Extract stage** of the ETL: bad input is stopped at the source instead of cleaned up after it's loaded. It never blocks the user: "Shoot anyway" always works and just puts a review dot on the piece.
- **Isn't the type check a blocking ML call on a request thread?** Yes, on purpose, and it's the one exception to that rule (CLAUDE.md §11). The camera needs an answer while you're aiming, so it's one bounded model pass (~20-80 ms on GPU, ~55 ms on CPU in Docker), never the whole pipeline. If the models are still loading it answers `503` at once instead of waiting.
- **What happens if Google or Open-Meteo is down?** Calls have timeouts (10s / 5s). Weather falls back to the last cached value, otherwise a clear error. Sign-in shows a readable error. Nothing hangs.
- **And if one of your own services goes down?** Each one fails fast and says so (Phase 7, tested by stopping them for real). Redis down: uploads and feedback run in the API's own thread pool after about a second, and the worker reconnects when Redis is back. The worker down: the job waits safely in the queue; after 30 s the camera says "taking longer than usual", and after 15 minutes the job fails with a reason (the photo is kept). Photo storage down: the upload answers `503` and saves nothing. Before the demo, `fittr.sh preflight` checks all of it in one command.

---

## 7. Development status

_Last updated: 2026-12-07. Branch: `feat/demo-seed`._

**Test suite:** `pytest` → **282 passed** (backend, run 2026-12-07; includes 13 tests of the real models, which are skipped on a machine without the weights). Frontend: `npm test` → **22 passed** (the guided-capture checks and the zine display helpers).

### ✅ Done (from the initial scaffold)

- All 13 planned pages plus a capsule planner and analytics page
- Async upload: `202` + `job_id`, job polling, background worker (Celery, or a thread pool locally)
- Security middleware: CORS, rate limiting, JWT, Pydantic validation, real-file-type upload guard, uniform errors, audit log
- IDOR protection on every item/outfit/job/capsule query
- Private images through expiring signed URLs
- **Weather to spec (Phase 2):** `/api/weather` needs a login, uses one `WeatherContext`, the full WMO lookup and a 10-minute Redis cache per rounded coordinate. No made-up weather: no location → "set your city", provider down → last reading marked stale, else a clear error. City search + saved city in Settings. `/generate` fetches the weather itself
- **Google-only sign-in (Phase 1):** the server exchanges Google's code and verifies the ID token (signature, `aud`, `iss`, `exp`, `email_verified`) before mapping the claims onto `users`. No password endpoints, no mock bypass
- **Recommender to spec (Phase 3):** the CLAUDE.md section 8 engine: weather filter → top 8 per slot by vector similarity to your taste vector → score = 0.40 color + 0.30 weather + 0.30 taste − rejected pairs − recently shown. The response explains the score. Feedback is a log (accept / reject / worn), a retried tap counts once, and the taste vector updates in the background (Celery queue). Outfits store each piece with its slot (top, bottom, shoes, ...) for the head-to-toe display
- **Real CV models (Phase 4):** SAM2 cut-out, k-means colors, OpenFashionCLIP zero-shot category/type/style + 512-d embedding, weather range lookup, in the worker on GPU or CPU. A labelled stand-in takes over if the models can't load, and `/api/health` says which one is active
- **Guided capture (Phase 4b):** `/wardrobe/upload` is a camera with an outline for the garment type and six live checks (light, steady, plain background, all in frame, fills the outline, right type). It shoots by itself when all are green; "Shoot anyway" and the gallery always work but mark the piece for review. Check 6 asks OpenFashionCLIP (`POST /api/capture/check`, ~20-80 ms on GPU). If the models aren't running, check 6 says "not checked" and the other five still work. First screens in the Thrift Zine style
- **Thrift Zine restyle (Phase 4c):** every screen in the zine look, with a bottom nav (TODAY · CLOSET · + SNAP · MIX · YOU). Today, Result, History, Favorites and the capsule planner show outfits as a **head-to-toe stack of the real cut-outs** (cap → layer → top → bottom → shoes, by slot). The Result page has a **score receipt**: color ×0.40, weather ×0.30, taste ×0.30, minus penalties, plus the color rule in words. It is stored with the outfit, so it survives a reload. The YOU page has °F, calm mode and camera-buzz switches. Signed-out visitors get a clear "sign in" card instead of half-loaded pages
- Docker Compose stack: Postgres+pgvector, Redis, MinIO, API, worker, frontend
- Hookify git guardrails (`.claude/`), plus this file and CLAUDE.md

### 🔧 Known problems (being fixed, in this order)

| # | Problem | Why it matters | Phase |
|---|---|---|---|
| 1 | ~~Email/password login still exists~~ **Fixed:** removed (endpoints, schemas, hashing, `password_hash`, login form) | Contradicted the spec | 1 |
| 2 | ~~A "mock Google" shortcut lets anyone sign in as any email~~ **Fixed:** removed; without Google credentials sign-in returns `503 GOOGLE_NOT_CONFIGURED` | Account takeover | 1 |
| 3 | ~~Forgot-password returns the reset token in the response~~ **Fixed:** endpoint removed | Anyone could reset anyone's password | 1 |
| 4 | ~~Password reset crashes (`secrets.time` doesn't exist)~~ **Fixed:** endpoint removed | 500 error | 1 |
| 5 | ~~Google's ID token is not verified~~ **Fixed:** verified against Google's keys (`backend/app/core/google_oidc.py`); userinfo call removed | Spec requires signature + audience checks | 1 |
| 6 | ~~SQLite temp files (`fittr.db-wal`, `-shm`) are committed~~ **Fixed:** untracked and ignored (still in old history) | May contain real data; repo noise | 0 |
| 7 | ~~`/api/weather` needs no login, has no cache, no geocoding; Fog maps to "Pleasant"~~ **Fixed:** JWT, 10-min cache, geocoding + saved city, full WMO table | Open proxy; slower; manual-city fallback missing | 2 |
| 8 | ~~`rain_probability` vs `precipitation_mm` mismatch (Section 5)~~ **Fixed:** one `WeatherContext`; engine reads `is_raining`; server fetches weather in `/generate` | Rain never reached the engine | 2 |
| 9 | ~~The recommender loops in Python instead of a pgvector query; no `preference_vector`, `outfit_items` or `outfit_feedback` tables~~ **Fixed:** section 8 engine, new tables, async taste-vector update. **Verified on a real pgvector Postgres** (throwaway container): migration, HNSW index, candidate query (same top 8 as the exact ranking), feedback idempotency, account delete; then end to end over HTTP with the real Celery worker, a copy of the real dev database, 4 servers starting at once, and a browser click-through (Mix → Accept / Worn / Reject → History) | Doesn't match the locked algorithm | 3 |
| 10 | ~~CV is a **heuristic stand-in**: background removal by corner color, category from image shape, made-up embeddings~~ **Fixed:** SAM2 + OpenFashionCLIP run in the worker. The stand-in is kept only as a labelled fallback (`cv_backend = heuristic`, review dot, honest job text) | The README said SAM2/OpenFashionCLIP, but they weren't installed | 4 |
| 11 | ~~README overstates the AI and lists files that don't exist~~ **Fixed:** rewritten in Phase 5 part 2 to describe the finished app (screens, the four requirements, both run modes, what the AI does and doesn't) | Panel may read it | 5 |
| 12 | ~~Hard-coded fallback secrets in config / docker-compose~~ **Fixed:** secrets come from env; only labelled `dev-only-` defaults remain, and production refuses to start with them | Must come from env | 1 |
| 13 | ~~Location denied or timed out → weather silently defaults to **New York** (frontend `useWeather.js` and backend `weather.py`); a failed weather call shows **made-up** "Pleasant, Clear sky" weather | Outfits get picked for the wrong city's weather with no warning; breaks the "never invent fake weather" rule (CLAUDE.md §7.2)~~ **Fixed:** no default city and no fake weather anywhere; the app asks for a city instead. For the demo, set the city in Settings so it doesn't depend on the laptop's location | 2 |
| 14 | ~~On Postgres, embeddings came back as numpy arrays, so listing any garment with an embedding (`has_embedding`) and the capsule planner's similarity check crashed~~ **Fixed:** the embedding column type always returns a plain list. Present since the initial scaffold; found while verifying Phase 3 on Postgres (SQLite never showed it) | The wardrobe page on the Docker stack failed once the CV worker had written embeddings | 3 |
| 15 | ~~`USE_CELERY` was never read from the environment, so under Docker every CV and preference job ran in the API's thread pool and the `celery-worker` container received nothing~~ **Fixed:** read from env, `docker-compose.yml` turns it on for the backend. Verified with a real Redis + Celery worker: 8 uploads and the preference update all ran in the worker | The "message-oriented middleware" box (§2.4a) was not actually in use | 3 |
| 16 | ~~On pgvector older than 0.8, a filtered candidate query can return too few rows (even none), which crashed outfit generation~~ **Fixed:** a short result falls back to the exact ranking, with a warning in the log | Crash on an older Postgres image | 3 |
| 17 | ~~The CV stand-in never fills `weather_suitability` (§7.3 lookup table is missing): every garment keeps the default 10-30 °C, rain-safe. With a category hint, the subcategory can also contradict the category (boots tagged "trousers")~~ **Fixed:** §7.3 lookup table for both backends (also re-applied when a user corrects the type); a category hint limits the type to that category | The weather filter had nothing to filter on, so shorts could be picked for 10 °C rain | 4 |
| 18 | ~~Color-rule **labels**: `COMPLEMENTARY_PAIRS` includes neutral pairs (black/gray, black/white), so outfits like navy + black + white are labelled "complementary". The score is fine; only the name in the breakdown is wrong~~ **Fixed:** black, white, gray and charcoal have no hue, so a pair with one of them never gets the "complementary" label (navy + black + white is now "neutral-balance"). Scores are unchanged | A panelist reading the score receipt will ask why black and gray are complements | 3 |
| 19 | ~~Uploads on the Docker stack always failed (500), and images never showed~~ **Fixed:** (1) every write asked MinIO for encryption it has no key for, (2) nothing created the bucket, (3) image links pointed at `http://minio:9000`, which the browser can't reach. The encryption header is now opt-in, the bucket is created on first upload (private), and images always load through the signed `/api/items/media/...` link. Present since the initial scaffold; local mode hid all three | Nobody could add a garment on the Docker stack | 3 |
| 20 | ~~Every picture on the analytics and capsule pages was broken~~ **Fixed:** those pages used an unsigned `/api/items/media/<key>` link, which the media endpoint refuses (403) since images became signed-only. They now get the same signed, expiring link as the rest. Found while restyling them in Phase 4c | Two whole pages showed no garments | 4c |
| 21 | ~~`demo-seed` stopped with `429 TOO_MANY_REQUESTS`~~ **Fixed:** the per-user rate limit (pre-launch fixes) also counts the seed's job polling (16 photos polled every second); the seed now waits and retries on a `429` like any polite client. Found while preparing the demo script | The demo account couldn't be seeded | 5 |
| 22 | ~~Closet stats repeats a garment's color in its tip ("Layer this cream Cream jacket ...")~~ **Fixed:** the color is said once; a typed name is kept as typed | Small, but it's on a demo-able page | 7 |
| 23 | ~~A piece still processing, or one the CV pipeline gave up on (no cut-out, no embedding), could be dressed in outfits and the reels as a raw photo~~ **Fixed:** `items.status` is real; only `ready` pieces are dressed, and locking or scoring one that isn't is a `400` | A just-snapped top could show up on Today as a raw photo | 7 |
| 24 | ~~A job nobody finishes (worker down, API restarted mid-job) left the camera's receipt polling forever~~ **Fixed:** failed with a reason after 15 minutes; the receipt says "taking longer than usual" after 30 s | Looked like a frozen screen | 7 |
| 25 | ~~On Postgres, a failed CV job could stay `processing` forever: its failure text was longer than the column~~ **Fixed:** trimmed to fit, with a test. SQLite never showed it | A failure nobody could see | 7 |
| 26 | ~~Redis down: every upload and feedback tap waited 64 s before falling back~~ **Fixed:** about 1 s, then the queue is skipped for 30 s | The app looked frozen | 7 |
| 27 | ~~A silent MinIO/S3 kept one upload waiting 111 s, then a bare 500~~ **Fixed:** gives up in about 6.5 s with `503 STORAGE_UNAVAILABLE`, nothing saved | Same | 7 |
| 28 | ~~`is_favorite: "false"` was read as yes~~ **Fixed:** only a real boolean | Contract bug | 7 |

### 🗺️ Roadmap

| Phase | Goal | Status |
|---|---|---|
| 0 | Repo hygiene: guardrails, docs, untrack DB files | In progress |
| 1 | **Google-only auth**: verify the ID token, remove password endpoints, the mock bypass and the login form | Done in PR (`feat/google-only-auth`) |
| 2 | **Weather integration to spec**: JWT, 10-min cache, geocoding + manual city in Settings, one `WeatherContext` contract, server-side weather in `/generate` | Done in PR (`feat/weather-to-spec`) |
| 3 | **Recommender to spec**: pgvector ANN, new tables, async preference-vector update | Done in PR (`feat/recommender-to-spec`), verified on Postgres |
| 4 | **Real CV models** (SAM2 + OpenFashionCLIP), benchmark speed, or document the stand-in honestly | Done in PR (`feat/real-cv-models`): GPU 0.3 s, CPU 1.5 s per garment |
| 4b | **Guided capture**: camera screen, 6 live checks, green-light outline, `/api/capture/check` (CLAUDE.md §10) | Done in PR (`feat/guided-capture`), in Thrift Zine |
| 4c | **Thrift Zine restyle**: new Tailwind tokens, fonts and textures; head-to-toe outfit stack on Today, Result and History (CLAUDE.md §3 item 5) | Done in PR (`feat/thrift-zine-restyle`) |
| 5 | **Defense prep**, part 1: `flask demo-seed` fills a demo account with ~15 garments and an outfit history | Done in PR (`feat/demo-seed`) |
| 6 | **Feel and finish** (team decision 2026-12-07): real names and no placeholder content anywhere, calmer screens with one hero each, one signature moment (the daily "issue" with your outfit as the cover look; Shuffle flips to the next issue), then page transitions, shuffle animation and quiet UI sounds (off switch on YOU; calm mode and reduced-motion turn them down) | Done on branch `feat/feel-and-finish` (cover transition: page turn) |
| D | **Deployment** (team decision 2026-12-08): live at https://fittr.dcism.org on the DCISM server, no-Docker mode (SQLite); `deploy/dcism/fittr.sh` + `docs/DEPLOY.md` | Kit done on branch `feat/deploy-dcism`, tested on a Debian 13 copy of the server |
| 5 | **Defense prep**, part 2: rewrite the README and write the demo script, after the deployment so they describe the live site | Done on branch `docs/readme-and-demo` (`docs/DEMO.md`) |
| 7 | **Hardening**: deep code review, failure tests (Google, Open-Meteo, Redis or the worker down), limit and load tests, demo-day run tooling; last, repo cleanup and a fresh-clone check | Done on branch `feat/hardening` except the real-phone pass (team) and a preflight on the real server |

Each phase lands as its own branch + PR. Watch the PR list to follow along.

---

## 8. Running it yourself (for demo practice)

```bash
# Backend (terminal 1)
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows
pip install -r requirements.txt
python run.py                   # http://localhost:5000/api/health

# Frontend (terminal 2)
cd frontend
npm install
npm run dev                     # http://localhost:3000
```

Without Docker the app uses SQLite, local file storage and a local thread pool, so nothing else needs installing. With Docker: `docker compose up --build`.

**For the real garment-recognition models** (otherwise uploads use the labelled stand-in), follow "Garment recognition models" in the README: install torch + `requirements-cv.txt`, then `flask --app run cv-download` (about 2 GB). Check with `flask --app run cv-status --load` or `http://localhost:5000/api/health`.

**A demo closet in one command.** Sign in once with the Google account you'll demo with and save a city (or pass `--city`). Put photos in `backend/demo_photos/`, one subfolder per type (`top`, `jacket`, `pants`, `shorts`, `skirt`, `shoes`, `socks`, `cap`); that folder is never committed. Then, in `backend/`:

```bash
flask --app run demo-seed --email you@gmail.com --photos demo_photos --city "Cebu City"
```

It uploads every photo through the real API and models, then makes 6 outfits with the real engine (worn, accepted, rejected, one favorite), so Today, History, Favorites and the taste vector aren't empty. Re-seeding: add `--reset` (it asks before deleting that account's garments and photos). It refuses to seed with the stand-in unless you add `--allow-standin`. With Docker: `docker compose exec backend flask --app run demo-seed ...`.

**The guided camera** works at `http://localhost:3000` on the laptop (browsers allow the camera on localhost). On a phone over the network it needs HTTPS (for example a tunnel); without it the page falls back to the gallery picker.

**To sign in you need a Google OAuth client** (sign-in is Google-only, and there is no demo/mock login any more). It's free and takes about 5 minutes: follow the steps in `backend/.env.example`, then put the client ID and secret in `backend/.env` (without Docker) or in the root `.env` (Docker). Add your own Google account as a test user on the consent screen.

---

## 9. Before the defense — personal checklist

- [ ] I can draw the diagram in Section 3 from memory and name the internal API, both external APIs and the middleware
- [ ] I can walk through all four flows in Section 4, saying *what* moves, *how*, and *when*
- [ ] I can explain one structural and one value transformation from Section 5
- [ ] I can define coupling, contract, payload, sync vs async, idempotency, and latency vs throughput **using fittr examples**
- [ ] I can explain point-to-point vs middleware vs SOA and say which one fittr is, and why
- [ ] I know the current status of every item in Section 7 and won't overclaim
- [ ] I have run the app locally at least once and uploaded a garment

---

## 10. Progress log

| Date | Change |
|---|---|
| 2026-12-09 | **QA round 1** (branch `fix/qa-round-1`, stacked on `feat/icons-and-me`; from the team's QA test document). **Retake photo** on the upload receipt after a photo is filed or fails: it deletes the piece the last photo made and opens the camera on the same type; Try again also clears a failed piece first. A `502` page from the live site's proxy now reads as a plain sentence, not "502 - Bad Gateway". **Closet:** a + Add a piece card first on the rack (on Tops, Layers, Shoes or Headwear it opens that camera; it stays on an empty tab), and Extras is split into **Headwear** (caps, beanies, hats) and **Accessories** (by subcategory, display only). **Rename outfits** from Past outfits: `PATCH /api/outfits/<id>` `{custom_name}` with an IDOR test; new nullable `outfits.custom_name`, added on startup. **Trip planner:** each day picks Casual / Transit / Work / Formal, and the occasion now changes the picks (until now it only named the capsule): pieces score a fit from subcategory and style tags, the packed set covers every day, each day is dressed for its own, and a trip mixing dressy and casual days packs a second pair of shoes (`app/services/occasion.py`, trip planner only; the outfit engine is unchanged). **Still open:** the QA tester's broken white-pants cut-out (needs the original photo) and the cause of the 502 on the live site (needs the API log). Verified in a browser on a throwaway backend. Tests: 366 backend + 46 frontend. |
| 2026-12-08 | **The desk on computers** (branch `feat/icons-and-me`; Johnfranz: the cream either side of the phone column looked empty on a computer). From 768 px the column is a sheet of paper taped to a cutting-mat desk (2px ink border, hard shadow); from 1024 px the page's name runs down the left margin in faint outline letters and a colophon and barcode down the right. All in `ZineShell` and CSS, decoration only (`aria-hidden`, never tappable); phones and the landing page are unchanged, calm mode straightens the tape. Verified at 1440, 1100, 800 and 390 px with no sideways scroll. |
| 2026-12-08 | **Icons on Today, YOU and Plan** (branch `feat/icons-and-me`; Johnfranz: the text rows read as plain, YOU felt cluttered, the trip planner was easy to miss). **Today:** Past outfits and Your closet are icon tiles (a clock with an arrow turning back, drawn to match; a wardrobe with a tomato badge counting the pieces to check), each with its plain label underneath and the full count read out to screen readers. **YOU:** style, shape and sizes and the quiz link moved onto the library card; the rest is three groups (Settings, More, Account), an icon on every row. **Plan:** Trip packing planner is a full-width ink button with a suitcase and a line saying what it does. All icons live in `components/zine/Icon.js` (was `NavIcons.js`). Verified in a browser on a throwaway backend at phone width. |
| 2026-12-08 | **Landing page for a full window, with a walkthrough** (branch `feat/landing-desktop`, stacked on `feat/newcomer-tutorial`; Johnfranz: the landing page should fill a desktop screen and show the app like a promo video). On a laptop: the zine cover and **Continue with Google** on the left, a 16-second looping walkthrough in a taped-on phone on the right; on a phone, one column as before. The four scenes are the app's real steps: the guided camera turns green and takes the photo, SAM2 cuts it out and the receipt prints the real tags, the reels stop on today's outfit and the score stamps down, Wear this and YES!. The clothes are Johnfranz's demo photos (his choice), cut out by the real models with `backend/scripts/landing_assets.py` (92 KB in all); white-sneakers is left out (white on white, its mask had holes). The cover lines (P.03 / P.07 / P.12) jump to their scene; pause / play; it stops off screen; reduced motion shows the four scenes as still frames (calm mode plays it, toned down); no sound. Checked in a browser at 1440, 1280 and 390 px, with reduced motion and calm mode; the check found two layout bugs (the camera scene cut off the sleeves, the still frames were too short / too narrow on phones), both fixed. **Then, from Johnfranz's review the same day:** calm mode plays it toned down (it showed frozen frames, which looked like a waste); every scene uses its space and sits on halftone paper, with a mustard sheet behind the phone for depth; scene 1 is a phone camera (hint text, sprockets, outline turning green, the shutter ring filling, then the shot), scene 2 the real processing receipt (the job's steps, then the tags and Approved), scene 3 shows the draw (tap New outfit, the reels spin through the closet and stop head to toe) and scene 4 is the same Today screen where Wear this stamps YES! logged (no more look floating on its own); the reel columns line up and the camera's empty sides are the photo's own gray. Tests: 6 new backend (the image script), 63 frontend; `next build` OK. |
| 2026-12-08 | **Newcomer tutorial** (branch `feat/newcomer-tutorial`, stacked on `feat/plain-labels`; Johnfranz: new users had no idea where to tap). **Getting started** checklist on Today (add a top and a bottom, get today's outfit, wear one) that ticks itself off from the closet and past outfits, with the next step highlighted; until there's a top and a bottom, Today's main button is **+ Add a piece** (Get today's outfit could only fail there). A **4-step tour** the first time an outfit is on Today: swipe a piece, the lock, New outfit, Wear this; each step outlines the real control and dims the rest; Skip / Next / Esc. Me → **Show me around again** replays it. No server change (browser prefs). Walked through as a new account on a throwaway backend at phone and desktop width; the walkthrough caught six bugs, all fixed (see `openspec/changes/newcomer-tutorial/tasks.md`). Tests: 54 frontend. |
| 2026-12-08 | **Plain words on everything you tap** (branch `feat/plain-labels`, stacked on `feat/ui-sounds`; Johnfranz: "I almost didn't understand it"). The zine look stays; the labels say what they do: **New outfit** (was Spin next issue), **Change the rest** (Spin the rest), **Get today's outfit** (Print today's issue), **Wear this** / **See it** (Wear it / Wear your mix / Open it), **Past outfits** (Back issues), **Your closet** (The rack), **Make my outfit** (Print this fit), **Pick the occasion** (Pick your scene), **Trip packing planner** (Capsule planner), stamp **NEW** (MIXED); nav **Today · Closet · Add · Plan · Me** (was Snap, Mix, You). Decoration that isn't tapped (masthead, issue numbers, the library-card look) keeps the zine wording. Routes and the API are unchanged. README and `docs/DEMO.md` use the new words: **re-read the demo script before rehearsing.** Checked at 390 px: every button row stays on one line; `next build` OK. Tests: 46 frontend. |
| 2026-12-08 | **Hover and press sounds** (branch `feat/ui-sounds`, Johnfranz's request: most of the app felt silent). Everything tappable now has a faint blip when a mouse moves onto it (never on touch) and a paper click when pressed (mouse, touch, Enter or Space). Wear, the YES / NOPE / Worn stamps and the Sounds switch keep their own sound and skip the click. One page-wide listener (`lib/uiSound.js`, mounted in `ZineShell`), so new buttons get it for free. The old rules still hold: nothing before the first tap, the Sounds switch, calm mode. Verified in a browser: hover, press, Enter, plain text, right-click, disabled, touch hover, own-sound buttons, Sounds off and calm mode each behave as above. **Everyone:** run `npm install` in `frontend/` if you haven't since the Next 15 upgrade. Tests: 46 frontend. |
| 2026-12-08 | **Phase 7 (hardening)** on branch `feat/hardening`, stacked on `docs/readme-and-demo`. **Bugs fixed, each with a test** (known problems #22-28): pieces still processing or failed were dressed in outfits (now `items.status`, only `ready` pieces); a job nobody finishes left the camera polling forever (fails after 15 min; "taking longer than usual" after 30 s); a failed job could stay `processing` on Postgres (text too long for the column); Redis down cost 64 s per upload (now ~1 s, then the queue is skipped for 30 s); a silent MinIO cost 111 s (now ~6.5 s and a `503`); `is_favorite: "false"` meant yes; closet stats repeated the color. **Run for real:** Redis stopped and restarted under a live worker, the worker stopped (the queued job survived), a silent storage endpoint. **Load** (Linux container like the live site): 20 people 37.6 req/s, p95 42 ms; 50 people p95 0.7 s; 100 people 73 req/s, p95 1.2 s; 0 errors in all. **New:** `flask preflight` / `fittr.sh preflight` (every service, the demo account and a dry run of today's outfit; PASS/WARN/FAIL), `backend/scripts/loadtest.py`, `requirements-dev.txt`. **Cleanup:** fittr-only `.gitignore`, `.agents/` untracked, the nine finished OpenSpec changes archived (links updated). **Fresh clone:** 344 passed + 13 model tests skipped (no weights), 40 frontend, `next build` OK; it found pytest missing from every requirements file (fixed). **Team to do:** a real-phone pass on the live site, and `fittr.sh preflight` on the server once it's up. Details: `openspec/changes/hardening/design.md`. **Everyone:** `pip install -r requirements-dev.txt` to run the tests. Tests: 357 backend + 40 frontend. |
| 2026-12-08 | **Phase 5, part 2 (README and demo script)** on branch `docs/readme-and-demo`, stacked on `fix/pre-launch`. **README** rewritten for the finished app: what each screen does, the four requirements, the two run modes (the live site runs the no-Docker one), how an outfit is picked, what the AI does and doesn't do, setup, demo seed, credits. **`docs/DEMO.md`**: a 10-minute defense script (driver + narrator; each step says what to click, what to say and which requirement it proves), a 6-minute short version, checklists for the day before and 30 minutes before, Plan A (live site) / Plan B (laptop), and what to do and say when something breaks. Every step was run in a browser on a throwaway server with the 16 demo photos on the real models: the Seoul switch (7 °C: jacket and jeans), Mix → score receipt → Not for me → NOPE, and the console checks (401 without a token, 404 on a teammate's garment). The camera step was not re-run here (no camera in the test browser; it was verified with a fake feed in Phase 4b). Found on the way: known problem #21 (fixed on `fix/pre-launch`) and #22 (open, Phase 7). **Team:** rehearse with the script twice, once on each plan. The live site answered 503 on 2026-12-08: run `fittr.sh status` on the server. |
| 2026-12-08 | **Pre-launch review fixes** (branch `fix/pre-launch`, stacked on `feat/issue-reels`), one commit each: deleting an account now removes every row and photo; the Google sign-in `state` is tied to the browser that started it (login CSRF); sign-out revokes refresh tokens (`users.token_version`); a per-user rate limit on every signed-in route (300/minute) plus tighter ones on generate, score, capsule and feedback, and a thread-safe limiter that forgets idle visitors; a closet cap (`MAX_ITEMS_PER_USER`, 300, `409 CLOSET_FULL`) and checked upload form fields; validation errors are `400` as the spec says (were `422`); analytics `?window=` clamped to 1-365; production refuses secrets under 32 bytes; backend packages with known vulnerabilities upgraded (Flask 3.1.3, PyJWT 2.15.1, cryptography 51, Pillow 13, requests 2.34); Next.js 14 -> 15.5.29 (npm audit clean); security headers on pages (CSP in production, HSTS, nosniff, frame DENY, Permissions-Policy) and on API responses (JSON never cached). Verified on a throwaway production build with the new packages: every page signed in, no CSP violations or console errors, reels spin and score. **Everyone:** run `pip install -r requirements.txt` and `npm install` after pulling. Tests: 329 backend + 39 frontend. |
| 2026-12-08 | **Issue reels, icon nav, hover states** (branch `feat/issue-reels`, Johnfranz's direction: "a literal roll of clothes every issue"). **Today:** the cover look is slot-machine reels of your own clothes, one per body part; Spin, swipe, lock. **Engine:** `/generate` takes `locked` and returns `reels` (every piece per slot, ranked by the score of the look with it swapped in); new read-only `POST /api/outfits/score` gives a look you built its live score; Wear saves exactly that look. A look you built skips the recent penalty (it only stops Mix repeating itself). Ids are checked by id and owner (IDOR test). **Nav:** icon tabs (Streamline Atlas Line) whose labels slide out on hover/focus; the current tab always shows its label. **Hover:** one lift-and-press language for buttons, closet cards, tabs, rows and links, only on devices that can hover. Verified in a browser on a throwaway backend: spin, swipe → live score, lock → spin keeps it, Wear your mix → result page with the same score. Tests: 315 backend + 39 frontend. |
| 2026-12-08 | **Deployment kit for fittr.dcism.org** (branch `feat/deploy-dcism`). The school server gives each subdomain one port (Custom app hosting) and has Python 3.13, Node 24 and Postgres without pgvector, but no Docker, Redis or admin rights, so it runs the no-Docker mode: Next.js on the subdomain's port proxies `/api` to gunicorn on a private port, data in `~/fittr-data`. `fittr.sh` does setup (generated secrets), start/stop/status/logs, update, cron keep-alive and the CPU models. Also fixed: the rate limiter trusted the visitor's own `X-Forwarded-For` (now `TRUSTED_PROXY_HOPS` + ProxyFix). Tested end to end on a Debian 13 + Python 3.13 + Node 24 container as a normal user: fresh clone, setup, sign-in start, uploads, signed images, an outfit with live weather, crash recovery by cron's `ensure`, restart, update from git. The test caught four script bugs (a leaked lock, stale pid file, gunicorn's master surviving a restart, a silent pipefail exit), all fixed. Models on CPU: 1.7 s per garment, about 2.1 GB of memory in all (350 MB without). |
| 2026-12-08 | **Errors never show a debugger page** (PR #14): a teammate's sign-in crash reached the browser as Werkzeug's debugger. A catch-all handler returns the JSON error, `python run.py` no longer turns on the debugger by default (and listens on 127.0.0.1), and a missing `cryptography` package gets a clear message. Use Python 3.13: `requirements.txt` doesn't install on 3.14. |
| 2026-12-07 | **Phase 6: back to the pre-follow-up board** (team decision). The follow-ups after the first Phase 6 build (colorless names for flagged pieces, `cv-recolor`, real-world and shorter shorts slots, drawing single shoes as pairs) made the board look worse, so every file went back to the first Phase 6 build. Kept on top: the cover transition pick and the socks rule (next rows). |
| 2026-12-07 | **Socks never replace shoes** (an outfit came out with socks and no shoes): with any shoes owned, only shoes are footwear candidates, in outfits and the capsule planner; socks only when no shoes are owned (CLAUDE.md 8). |
| 2026-12-07 | **Shorts on the board** (a pair of shorts came out as big as jeans): the bottom row is sized for trousers, so shorts are now drawn at half its height from the waistband, with their label beside them. The row height is unchanged, so outfits without shorts look exactly as before (CLAUDE.md 3). |
| 2026-12-07 | **Phase 6: cover transition picked.** Johnfranz kept the **page turn**; the print run, the paste-up and the picker on YOU are deleted. |
| 2026-12-07 | **Phase 6 (feel and finish)** on branch `feat/feel-and-finish` (stacked on `feat/demo-seed`). **Names:** a garment uploaded without a name is named from its tags once tagged ("Navy jeans", not "New Garment" or "Top"); fixing the tags renames it while the name is still automatic; a typed name is never touched; old placeholder names are fixed once on startup (CLAUDE.md 6 and 7.3). **Look:** the outfit is a flat-lay (one scale, pieces tucked under each other, jacket behind the top); Today is the daily issue, a zine cover with the outfit as the cover look; Next issue turns to the next issue with one of three transitions to try on YOU (page turn, print run, paste-up). One hero per screen: color swatches instead of the native select, only the chosen scene is a full ticket on Mix, back issues grouped by day with issue numbers. **Motion and sound:** page enter, printing receipt, landing stamp; quiet Web Audio sounds (no files) with a switch on YOU; calm mode fades and mutes, reduced motion turns animation off (CLAUDE.md 3). Dev: `NEXT_DIST_DIR` lets a second dev server run without sharing `.next`. Verified on a throwaway backend with the 16 demo photos on the real models: screenshots of every screen at 390 px, frame captures of all three transitions, reduced motion and calm mode checked, sound on/off checked, a layered (jacket) outfit checked, `next build` passes. **Team to do:** try the three cover transitions on YOU and pick one. Tests: 291 backend + 30 frontend. |
| 2026-12-07 | **Phase 5, part 1 (demo seed)** on branch `feat/demo-seed`: `flask --app run demo-seed --email ... --photos ...` fills one signed-in account through the real internal API (upload → queue → SAM2 + OpenFashionCLIP → engine → feedback), so nothing is tagged or scored by hand. Gallery photos go up as plain uploads with a category hint, never with made-up camera checks. Safety: refuses the stand-in unless `--allow-standin`, refuses to seed on top of an existing closet, `--reset` asks first and touches only that account. **Roadmap changed (team decision):** new Phase 6 "feel and finish" (the app looked like a template: placeholder names, every block boxed and loud, outfits shown as a parts list, no motion), the README and demo script move after it, and the hardening pass becomes Phase 7. Verified: a throwaway database with 16 of Johnfranz's photos on the GPU (37 s in all; 3 review dots; 6 different outfits; taste vector built in the model space), then a real refusal and `--reset` re-seed. Not yet run on the Docker stack (Celery path). Tests: 282 backend. |
| 2026-12-07 | **Phase 4c (Thrift Zine restyle)** on branch `feat/thrift-zine-restyle`: all screens rebuilt from the 12-screen canvas on one shared shell (`components/zine/`), with the head-to-toe outfit board from the real cut-outs, the score receipt, status stamps that differ in words (YES! / WORN / NOPE / MIXED), not only color, and inline confirms instead of `alert()` / `prompt()`. Backend: new `outfits.metrics` column, so the score breakdown comes back on `GET /api/outfits/<id>` and in history (additive). Where the canvas used mock data, the real contract wins: the style quiz saves one `style_preference` (the engine uses one), and the Mix "scenes" are the outfit's occasion. Old earthy components and tokens deleted. Found and fixed on the way: known problem #20 (unsigned images on analytics and capsule), and analytics styling prompts that said "New Garment". Verified: a throwaway backend (own SQLite + upload folder) with 15 real photos tagged by SAM2 + OpenFashionCLIP, every page screenshotted at 390 px signed in and out, and click-throughs of Shuffle (gives a different fit), Wear it → Result (logged + favorite), °F + calm mode, saving tags clears the review sticker, and capsule planning; `next build` passes for all 19 routes. Not yet tried: a real phone. Tests: 270 backend + 22 frontend. |
| 2026-12-07 | **Known problem #18 fixed** on branch `fix/color-rule-labels`: a pair with black, white, gray or charcoal is no longer labelled "complementary" in the score breakdown; the score itself is unchanged. Tests: 267 backend. |
| 2026-12-07 | **Phase 4b follow-up, from Johnfranz's own photos:** a dark gray cap was named "olive". Color names now use CIELAB distance, and a near-neutral only gets a neutral name (black, gray, white, cream). Re-run on the same 5 photos: cap gray, sneakers white, dress shoes black, jeans navy/denim, T-shirt black. Also added a safety rule: a SAM2 mask that runs along most of the photo's edge has swallowed the background, so it isn't trusted (plain-background mask + review dot). The T-shirt cut-out that prompted this was actually fine; the image viewer had hidden the transparency. Tests: 265 backend. |
| 2026-12-07 | **Phase 4b (guided capture)** on branch `feat/guided-capture`: `POST /api/capture/check` (check 6: OpenFashionCLIP zero-shot against the 8 §10.1 prompts, 2/s, frame guard, `503` instead of a guess when the models aren't ready); upload reads `capture_type` (category + subcategory family, new `items.capture_type`) and `capture_checks` (any failed check or a gallery photo → review dot); the API process keeps the models loaded (gunicorn 1 process × 8 threads, ~1.6 GB). Frontend: checks 1-5 as pure functions with `npm test`; the 3-step flow (pick type → live guide → processing receipt) in Thrift Zine, the first screens in the new style (team decision: Thrift Zine now, ahead of 4c). Found and fixed on the way: a too-small garment got the "background" hint (check 3 now measures the outline's core); the first CUDA pass took 773 ms (now warmed at load). Verified: real-model tests on the photos; HTTP timing on 127.0.0.1 (GPU 20-80 ms) and in a throwaway Docker container (CPU ~55 ms median); browser runs with a fake camera feed: auto-capture end to end with the real models (6/6, approved), busy background caught, "Shoot anyway" flagged for review, stand-in mode (check 6 "not checked", receipt says stand-in). Not yet tried: a real phone camera. Tests: 250 backend + 15 frontend. |
| 2026-12-06 | **Phase 4 (real CV models)** on branch `feat/real-cv-models`: SAM2-tiny (box-prompted, mask clean-up) + OpenFashionCLIP (zero-shot over ~25 labels, category confidence, style tags, 512-d embedding) in the worker; k-means colors; §7.3 weather lookup (fixes #17); labelled stand-in fallback with `CV_BACKEND`, `items.cv_backend`, `/api/health` → `cv`; vector spaces never mixed; `flask cv-download / cv-status / cv-wipe-items`; CPU torch in Docker. Fixes known problem #10. Verified: real-model tests on 4 public-domain photos (jeans, sneakers, boots correct at 0.94-1.00; a close-cropped shorts photo is flagged for review, not trusted); HTTP end to end on a real server (GPU) incl. cut-outs through signed links; the fallback live with the weights missing; the Docker image (Linux, Python 3.11, CPU) classifies the same photos. Team decision: stand-in garments are wiped and re-uploaded, not re-processed. Tests: 210 passed. |
| 2026-12-06 | **Phase 3 full verification** (throwaway Postgres + Redis + real Celery worker): uploads and preference updates run in the worker (found and fixed #15, `USE_CELERY` never set); thread-pool fallback works in a real server; the real dev database (copied, never touched) migrates cleanly; 4 servers starting at once migrate exactly once; two simultaneous identical `worn` requests count the wear once; 10 rolls give 10 different outfits with no repeats; browser click-through of Mix, Accept, Worn, Reject and History works. Fixed #16 (short pgvector result crash) and the result page's "weights have updated" claim. Found #17 (no weather ranges from the CV stand-in) and #18 (color-rule labels). Tests: 142 passed. |
| 2026-12-06 | **Phase 3 (recommender to spec)** on branch `feat/recommender-to-spec`: new `outfit_items`, `outfit_feedback` and `user_preference_vector` tables (old outfits copied over on startup); section 8 engine with weather filter, top-8 candidates per slot (pgvector on Postgres, same ranking in Python on SQLite), the 0.40 / 0.30 / 0.30 score, rejected-pair and recently-shown penalties, full score breakdown; feedback takes `{action}`, is idempotent and updates the taste vector asynchronously. Fixes known problem #9. CLAUDE.md sections 5, 6 and 8 updated (new `recent_penalty` term, team decision). Verified on a throwaway pgvector 0.8.7 Postgres: 15/15 checks, and with the HNSW index forced the per-user query returns the exact top 8 only because of `hnsw.iterative_scan` (0/8 without it). That run also found and fixed known problem #14 (numpy embeddings on Postgres, present since the scaffold). Tests: 135 passed. |
| 2026-12-06 | **Phase 2 (weather to spec)** on branch `feat/weather-to-spec`: one `WeatherContext`, full WMO lookup, JWT on `/api/weather`, 10-min Redis cache + last-known fallback, geocoding and a saved city in Settings, server-side weather in `/generate`, no New York default or fake weather. Fixes known problems #7, #8 and #13. CLAUDE.md sections 5 and 6 updated (`users.home_location`; `/generate` body is `{occasion?, lat?, lon?}`). Tests: 93 passed. |
| 2026-12-06 | **Phase 1 (Google-only auth)** on branch `feat/google-only-auth`: ID token verified (signature, aud, iss, exp, email_verified), password endpoints, mock bypass and login form removed, secrets from env only. Fixes known problems #1-#5 and #12. Signing in now needs a Google OAuth client (see Section 8). Tests: 45 passed. |
| 2026-12-06 | **Design direction changed** from earthy minimalist to **Thrift Zine** (textured 90s zine look + head-to-toe outfit visualizer), chosen by Johnfranz from three rounds of options. Full 12-screen suite is on the "fittr: 3 design directions" canvas, page "Thrift Zine · full suite". CLAUDE.md §3 item 5 updated. |
| 2026-12-06 | UI suite designed (12 mobile screens + capture spec board, on the "fittr UI Suite" canvas). Guided capture spec'd in CLAUDE.md §10. |
| 2026-12-06 | Codebase reviewed against the planning spec. Added CLAUDE.md (spec), COLLABORATORS.md (this file) and git guardrails. Johnfranz takes over as development lead. Test suite: 24 passed. |
