# fittr

fittr is a digital wardrobe and outfit-styling web app, built as a group capstone for IT 3206N (Integrative Programming and Technologies) at the University of San Carlos. Students photograph their own clothes. fittr tags each garment and suggests a complete outfit for the day based on the weather, color theory, and the user's own accept / reject / worn feedback.

> **Status: in development.** This README describes what the code does **today**. The full target design is in [CLAUDE.md](CLAUDE.md), and phase-by-phase progress and known problems are in [COLLABORATORS.md](COLLABORATORS.md) §7.

---

## The integration requirement

| Requirement | In fittr |
|---|---|
| **1 internal API** | The fittr REST API (Flask, `backend/app/api/`), used by our Next.js frontend through `frontend/src/lib/api.js` |
| **External API #1** | **Google Identity** (OAuth 2.0 / OpenID Connect) for sign-in |
| **External API #2** | **Open-Meteo** for weather, proxied by our server (the browser never calls it directly) |
| **Middleware** | The Flask API as the **hub** between the browser and every other system, **Redis + Celery** as a message queue for slow image processing, and an **HTTP middleware chain** (CORS → rate limit → JWT → validation → handler → error handler → audit log) |

Details, including the data mapping for each external API, are in CLAUDE.md §2 and §7.

---

## Architecture

```
Browser (Next.js) ──► fittr REST API (Flask hub) ──► Google Identity
                         │        │        └──────► Open-Meteo
                         │        └─► Redis queue ──► Celery worker (garment processing)
                         └─► Postgres + pgvector, S3 / MinIO (private images, signed URLs)
```

Each box runs as its own container (`docker-compose.yml`). Without Docker, the backend falls back to SQLite, a local thread pool instead of Celery, and local disk with signed URLs instead of S3, using the same API contract.

---

## What works today, and what doesn't yet

**Working**
- Google-only sign-in: server-side code exchange, and the ID token is verified (signature, audience, issuer, expiry, verified email) before any account is created
- Async garment upload: `202` + `job_id`, then job polling while the worker processes the image
- Security middleware: CORS, rate limiting, JWT, request validation, real file-type checks on uploads, one error shape, audit log
- Ownership checks on every item, outfit, job and capsule query (user B gets `404` on user A's data)
- Private images through expiring signed URLs
- Weather through the server-side Open-Meteo proxy: login required, cached 10 minutes per location, city search and a saved city in Settings, and no made-up weather when the location or the provider is unavailable
- Outfit generation (weather filter, pgvector candidate search, color-theory + taste re-rank) and accept / reject / worn feedback that updates a taste vector in the background
- **Garment recognition with pretrained models:** SAM2 cuts the garment out of the photo, OpenFashionCLIP names it (zero-shot, against text labels) and embeds it for the recommender; colors by k-means; weather range by lookup table. About 0.3 s per garment on a laptop GPU, 1.5 s on CPU. If the models aren't installed, a clearly labelled simple stand-in takes over and marks the garment for review (`GET /api/health` shows which is active)
- **Guided capture camera** (`/wardrobe/upload`): pick the garment type, then a live camera with an outline and six checks (light, steady, plain background, all in frame, fills the outline, right type). It shoots by itself when all six are green; "Shoot anyway" and the gallery always work but mark the piece for review. The first five checks run in the browser; the type check is `POST /api/capture/check` (OpenFashionCLIP zero-shot, about 20-80 ms on GPU). Without the models it says "not checked" and the other five still work. The camera needs `localhost` or HTTPS

**Not yet done (planned)**
- The **"Thrift Zine" visual redesign** of the rest of the app (Phase 4c). The capture screens already use it; the other pages still have the earlier look

No model is trained by us. The recommender is rule-based by design, and the CV models are pretrained (OpenFashionCLIP: Cartella et al., ICIAP 2023, CC BY-NC 4.0; SAM2: Meta, Apache 2.0).

---

## Running it

**Full stack (Docker):**
```bash
docker compose up --build
```
Frontend http://localhost:3000 · API http://localhost:5000 · MinIO console http://localhost:9001

**Without Docker:**
```bash
# backend
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python run.py

# frontend (second terminal)
cd frontend
npm install
npm run dev
```

**Garment recognition models (optional, about 2 GB):** without them, uploads use the labelled stand-in.
```bash
cd backend
# NVIDIA GPU (use .../whl/cpu instead for CPU only):
pip install torch==2.14.1 torchvision==0.29.1 --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements-cv.txt
flask --app run cv-download            # SAM2 + OpenFashionCLIP weights into backend/cv_weights/
flask --app run cv-status --load       # should say "active": "sam2+openfashionclip"
```
With Docker the image already has the packages; download the weights once with
`docker compose run --rm backend flask --app run cv-download`.

**Tests:**
```bash
cd backend
pytest -v            # real-model tests run too when the weights are present
pytest -m models     # only the real-model tests

cd frontend
npm test             # guided-capture checks (node --test, no extra packages)
```

Configuration comes from environment variables. Never commit a `.env` file.

**Sign-in needs a Google OAuth client.** There is no password login and no mock mode. Create a free OAuth client (steps in [backend/.env.example](backend/.env.example)) and put `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in `backend/.env` (running without Docker) or the root `.env` (Docker).

---

## Project docs

| File | What it's for |
|---|---|
| [CLAUDE.md](CLAUDE.md) | The authoritative spec: integrations, API contract, data model, recommender algorithm, design direction |
| [COLLABORATORS.md](COLLABORATORS.md) | Team guide: how the system works in plain terms, defense Q&A, development status, roadmap |
| `openspec/changes/` | Proposals for larger changes |

## License

See [LICENSE](LICENSE).
