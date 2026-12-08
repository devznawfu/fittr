# fittr

**The closet zine that dresses you.** fittr is a digital wardrobe for students.
Photograph your own clothes, and every morning fittr puts together a full outfit
from them for today's weather, using color theory and what you kept or skipped
before.

Group capstone for **IT 3206N, Integrative Programming and Technologies**,
University of San Carlos (DCISM). Live at **https://fittr.dcism.org**.

---

## What it does

| Screen | What you see |
|---|---|
| **Today** | The daily "issue": a zine cover with the weather as the cover line and today's outfit as the cover look. The look is a set of slot-machine reels made from your own clothes (cap, top, bottom, shoes, plus a jacket when it's cold). **New outfit** asks the engine again; you can swipe a reel to swap a piece, lock the ones you like. **Wear this outfit** keeps the look and opens its score receipt |
| **Add** | A guided camera. Pick the garment type, and an outline appears with six live checks (light, steady, plain background, all in frame, fills the outline, right type). It takes the photo itself when all six turn green. "Shoot anyway" and "Choose from gallery" always work |
| **Closet** | Every garment as a cut-out with its name, type and wear count. Pieces the AI wasn't sure about get a **CHECK ME?** sticker, and you can fix their tags |
| **Plan** | Pick the occasion (school, casual, date night, smart casual, gym) and tap **Make my outfit**. The result shows a **score receipt**: the score, its parts and the color rule used |
| **Me** | Your profile: your saved city for the weather, °F, calm mode, sounds, past outfits, closet stats, the trip packing planner, sign-out and account deletion |

Sign-in is **Google only**. fittr never stores a password.

---

## The integration requirement

The course asks for at least one internal API, two external APIs and a middleware layer.

| Requirement | In fittr |
|---|---|
| **Internal API** | The **fittr REST API** (Flask, `backend/app/api/`), used by our Next.js frontend through `frontend/src/lib/api.js`. JSON in and out, JWT bearer auth, and one error shape everywhere: `{"error": {"code", "message"}}` |
| **External API #1** | **Google Identity** (OAuth 2.0 / OpenID Connect). Our server exchanges the sign-in code and verifies Google's ID token (signature, audience, issuer, expiry, verified email) before it creates an account |
| **External API #2** | **Open-Meteo** (forecast + geocoding). Our server calls it, normalizes the answer into one `WeatherContext` and caches it for 10 minutes. The browser never calls Open-Meteo |
| **Middleware** | The API is the **hub** between the browser and every other system (no point-to-point links). **Redis + Celery** is a message queue between the API and the AI worker. Inside the API, every request runs through a fixed **middleware chain**: CORS → rate limit → JWT → validation → upload guard → handler → error handler → audit log |

The full answer to each (what moves, how, when, and the field-by-field data
mapping) is in [CLAUDE.md](CLAUDE.md) sections 2 and 7.

---

## Architecture

```
Browser (Next.js) ──► fittr REST API (Flask = the hub) ──► Google Identity
                         │        │        └────────────► Open-Meteo
                         │        └─► Redis queue ──► Celery worker (SAM2 + OpenFashionCLIP)
                         └─► Postgres + pgvector, S3 / MinIO (private photos, signed links)
```

fittr runs in two modes with **the same API contract**:

| | Full stack (`docker compose up`) | No-Docker mode (laptop dev, and the live site) |
|---|---|---|
| Database | Postgres + pgvector | SQLite (the same ranking, done in Python) |
| Background jobs | Redis + Celery worker | A thread pool inside the API |
| Photos | MinIO (S3) | Local disk |

Either way, photos are only served through signed links that expire within an hour.

### How an outfit is picked

The recommender is **rule-based on purpose** (no model is trained), in four steps:

1. **Weather filter:** keep what suits today's temperature and rain; below 14 °C the look gets a jacket (if you own one), above 26 °C it never does.
2. **Candidates:** the 8 pieces per slot closest to your taste vector (pgvector cosine distance).
3. **Score every combination:**
   `0.40 × color harmony + 0.30 × weather fit + 0.30 × your taste − rejected pairs − recently shown`
4. **Learn:** **Wear this outfit** (accept) and **Wore it** feed your taste vector, a running average of the pieces you kept (worn counts 1.5×), updated in the background. **Not for me** never touches the vector; it makes that pair of pieces less likely, and the penalty halves every 30 days.

The details are in [CLAUDE.md](CLAUDE.md) section 8. The research behind each rule, and its limits, are in `openspec/changes/archive/2026-12-06-recommender-to-spec/design.md`.

### What the AI does (and doesn't)

- **SAM2** (Meta) cuts the garment out of the photo. **OpenFashionCLIP** names it zero-shot (it compares the photo with about 25 text descriptions) and turns it into a 512-number vector for the recommender. Both are **pretrained**; we did not train them.
- Colors come from k-means on the cut-out. The weather range comes from a lookup table.
- If the models can't run, a **labelled stand-in** takes over. Those garments get the review sticker and say so on their page, and `GET /api/health` reports which one is active (`"cv": {"active": ...}`).
- Speed: about 0.3 s per garment on a laptop GPU and 1.5–2 s on CPU. Uploads are asynchronous (`202` + a job to poll), so nobody waits on it.

---

## Running it

You need **Python 3.13** (the requirements don't install on 3.14) and **Node 20+**.

**Without Docker:**

```bash
# backend (terminal 1)
cd backend
python -m venv .venv
.venv\Scripts\activate          # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python run.py                   # http://localhost:5000/api/health

# frontend (terminal 2)
cd frontend
npm install
npm run dev                     # http://localhost:3000
```

**Full stack:** `docker compose up --build` → frontend http://localhost:3000, API http://localhost:5000, MinIO console http://localhost:9001.

**Google sign-in** needs a free OAuth client (about 5 minutes; the steps are in
[backend/.env.example](backend/.env.example)). Put `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` in `backend/.env` (no Docker) or the root `.env` (Docker),
and add your Google account as a test user. Settings come only from environment
variables; never commit a `.env` file.

**The AI models (optional, about 2 GB).** Without them, uploads use the labelled stand-in.

```bash
cd backend
# NVIDIA GPU (for CPU only, use .../whl/cpu instead):
pip install torch==2.14.1 torchvision==0.29.1 --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements-cv.txt
flask --app run cv-download             # SAM2 + OpenFashionCLIP weights into backend/cv_weights/
flask --app run cv-status --load        # should say "active": "sam2+openfashionclip"
```

With Docker the image already has the packages; download the weights once with
`docker compose run --rm backend flask --app run cv-download`.

**A demo closet in one command.** Sign in once with the account you'll demo
with. Put photos in `backend/demo_photos/`, one subfolder per type (`top`,
`jacket`, `pants`, `shorts`, `skirt`, `shoes`, `socks`, `cap`; the folder is
never committed), then in `backend/`:

```bash
flask --app run demo-seed --email you@gmail.com --photos demo_photos --city "Cebu City"
```

It uploads every photo through the real API and models, then builds 6 outfits
with the real engine and feedback, so Today, Past outfits and the taste vector
aren't empty. `--reset` clears that account first (it asks before deleting).

**The camera** needs HTTPS or `localhost`. Elsewhere, the page falls back to the gallery picker.

**Tests:**

```bash
cd backend && pip install -r requirements-dev.txt   # once: adds pytest
pytest -v                        # the real-model tests also run when the weights are present
cd ../frontend && npm test       # capture checks, flat-lay, reels, motion rules
```

**The live site** runs the no-Docker mode on the DCISM web server.
[docs/DEPLOY.md](docs/DEPLOY.md) is the step-by-step guide (`deploy/dcism/fittr.sh`).

---

## Project docs

| File | For |
|---|---|
| [CLAUDE.md](CLAUDE.md) | The authoritative spec: integrations, API contract, data model, recommender, design rules |
| [COLLABORATORS.md](COLLABORATORS.md) | The team guide: how it works in course terms, defense Q&A, status, roadmap, progress log |
| [docs/DEMO.md](docs/DEMO.md) | The defense demo script, with the checks before it and what to do when something breaks |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Putting fittr on fittr.dcism.org and keeping it running |
| `openspec/changes/` | The design notes behind each larger change |

## Credits

- **OpenFashionCLIP:** Cartella et al., ICIAP 2023 (aimagelab), CC BY-NC 4.0
- **SAM2:** Meta AI, `facebook/sam2.1-hiera-tiny`, Apache 2.0
- **Weather and geocoding:** [Open-Meteo](https://open-meteo.com), CC BY 4.0
- **Nav icons:** [Streamline Atlas Line](https://www.streamlinehq.com/icons/atlas-line) (free set)
- **Fonts:** Anton, Space Mono, Instrument Serif (Google Fonts, SIL Open Font License)

Code: [MIT License](LICENSE).
