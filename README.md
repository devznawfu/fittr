# Fittr: AI-Powered Digital Wardrobe

Fittr is an AI-powered digital wardrobe and outfit-styling web application designed as a school capstone project for students and young adults seeking low-effort, aesthetically harmonized outfit coordination. Users snap raw photographs of their garments, and Fittr automatically segments the background, analyzes color palettes, indexes 512-dimensional OpenFashionCLIP style embeddings, and generates daily outfit combinations adapted to local weather, color harmony, and personalized feedback.

---

## 1. System Architecture

The application is structured into decoupled, asynchronous services:

- **Frontend:** Next.js application adhering strictly to a minimalist, calm, typography-led design system. Utilizes SSR for fast paint of wardrobe collections and CSR for interactive drag-and-drop uploads and outfit roulette.
- **Backend API Gateway:** Flask application managing JWT authentication with `httpOnly` refresh cookies, Pydantic schema validation, rate-limiting, and IDOR access control.
- **Database:** PostgreSQL with `pgvector` extension for 512-dimensional OpenFashionCLIP garment vector embeddings and similarity queries (with transparent SQLite development fallback).
- **Object Storage:** S3-compatible storage (AWS S3 / MinIO) for raw and processed garment cut-outs, served exclusively through temporary time-limited HMAC-signed URLs to prevent unauthorized access.
- **Async Worker Queue:** Celery + Redis for asynchronous computer vision tasks (SAM2 background segmentation, color quantization, and OpenFashionCLIP classification).
- **External Services:** Google OAuth 2.0 and proxied external Weather API (protecting third-party API credentials on the server).

---

## 2. Design System & Frontend Constraints

- **Color Palette:**
  - Base: Warm Cream / Off-White (`#F9F6F0`)
  - Accent Primary: Terracotta / Clay (`#E27D60`)
  - Secondary: Sage / Olive (`#85A389`)
  - Typography: Deep Umber / Espresso (`#3B322C`)
- **Layout Principles:**
  - Flat surfaces (ZERO drop shadows)
  - Soft corner radii (8px – 12px)
  - Hairline dividers (`border-[#3B322C]/10`)
  - Generous whitespace and typography-led hierarchy

---

## 3. Project File Structure

```text
fittr/
├── docker-compose.yml           # Local dev orchestration (Postgres, Redis, MinIO, Backend, Celery, Frontend)
├── fittr_system_requirements_and_architecture.md
├── README.md
│
├── frontend/                    # Next.js Application
│   ├── package.json
│   ├── tailwind.config.js       # Strict design system tokens
│   ├── next.config.js
│   ├── src/
│   │   ├── components/          # Layout, GarmentCard, OutfitCard, WeatherChip, LineArtHero
│   │   ├── hooks/               # useAuth, useWeather
│   │   ├── lib/                 # api.js client with auto-refresh token rotation
│   │   ├── store/               # authContext.js
│   │   ├── styles/              # globals.css
│   │   └── pages/               # Next.js Page Routes
│   │       ├── index.js                     # Landing with line-art hero & 3-step explainer
│   │       ├── login.js                     # Auth forms & Google OAuth
│   │       ├── auth/callback.js             # OAuth redirect handler
│   │       ├── onboarding.js                # Cold-start intake (silhouette, style, sizing)
│   │       ├── dashboard.js                 # Daily hub & weather chip
│   │       ├── wardrobe/
│   │       │   ├── index.js                 # Full closet grid with sage filter chips
│   │       │   ├── upload.js                # Minimalist dashed drop zone & calm CV status
│   │       │   └── item/[id].js             # Detail view & editable tag chips
│   │       ├── [category]/index.js          # Dynamic category pages (upperwear, etc.)
│   │       ├── favorites.js                 # Saved outfit groupings
│   │       ├── history.js                   # Past generated outfits log
│   │       ├── roulette/
│   │       │   ├── index.js                 # AI Outfit generator & Mix button
│   │       │   └── result/[id].js           # Flatlay stack with Reject / Worn / Accept actions
│   │       ├── account.js                   # Profile management
│   │       └── settings.js                  # Theme, units, location settings
│   │
├── backend/                     # Flask API Gateway & Workers
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── run.py                   # Dev server entry point
│   ├── app/
│   │   ├── __init__.py          # App factory, blueprints, CORS, extensions
│   │   ├── config.py            # Environment configurations
│   │   ├── api/                 # Blueprints (auth, users, items, outfits, weather)
│   │   ├── core/                # security.py, middleware.py
│   │   ├── models/              # SQLAlchemy models (User, Item, Outfit, AsyncJob)
│   │   ├── schemas/             # Pydantic validation schemas
│   │   ├── services/            # s3_service.py, ai_engine.py
│   │   └── tasks/               # celery_app.py, cv_pipeline.py
│   └── tests/                   # Pytest test suite
```

---

## 4. API Specification

### Authentication (`/api/auth`)
- `POST /api/auth/register` — Register with email, password, and name. Sets HttpOnly refresh token cookie.
- `POST /api/auth/login` — Login with credentials. Returns 15-minute JWT access token.
- `POST /api/auth/refresh` — Rotates access token via secure refresh cookie.
- `POST /api/auth/logout` — Revokes session and clears cookies.
- `GET /api/auth/google` — Generates Google consent screen URL with anti-CSRF state token.
- `GET /api/auth/google/callback` — Handles OAuth code exchange and provisions user session.
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` — Password recovery flow.

### Users (`/api/users`)
- `GET /api/users/me` — Retrieves current user profile.
- `PATCH /api/users/me` — Updates user profile attributes.
- `POST /api/users/me/onboarding` — Saves silhouette body type, aesthetic preference, and sizes.
- `DELETE /api/users/me` — Deletes user account and cascade deletes wardrobe and outfit records.

### Wardrobe Items (`/api/items`)
- `POST /api/items` — Multipart image upload. Initiates CV pipeline and returns `job_id`.
- `GET /api/items/jobs/<job_id>` — Polls asynchronous processing state and steps.
- `GET /api/items` — Lists closet garments with optional `category`, `color`, and `needs_review` filters.
- `GET /api/items/<id>` — Retrieves garment details. Enforces IDOR security.
- `PATCH /api/items/<id>` — Updates category, color, subcategory, or tags.
- `DELETE /api/items/<id>` — Purges garment record, embedding, and storage image.
- `GET /api/items/media/<key>` — Serves image with validated temporary signed HMAC signature.

### Outfits & Roulette (`/api/outfits`)
- `POST /api/outfits/generate` — Synthesizes outfit using weather data, color theory, and pgvector cosine similarity.
- `GET /api/outfits/<id>` — Retrieves outfit details and resolved item cards.
- `POST /api/outfits/<id>/feedback` — Submits feedback (`accepted`, `worn`, or `rejected`) to train the engine.
- `GET /api/outfits/favorites` — Lists starred outfit groupings.
- `POST /api/outfits/favorites` — Toggles favorite status.
- `GET /api/outfits/history` — Lists outfit generation and wear log.

### Weather Proxy (`/api/weather`)
- `GET /api/weather?lat=&lon=` — Proxies weather conditions, temperature, and synthesizes clothing advice.

---

## 5. Quickstart & Deployment

### Running with Docker Compose (Recommended)
All services (Postgres with pgvector, Redis, MinIO S3, Flask backend, Celery worker, and Next.js frontend) can be launched simultaneously:

```bash
docker compose up --build
```

- Frontend: [http://localhost:3000](http://localhost:3000)
- Backend API: [http://localhost:5000](http://localhost:5000)
- MinIO Console: [http://localhost:9001](http://localhost:9001)

### Running Locally (Without Docker)

#### 1. Backend Setup
```bash
cd backend
python -m venv .venv
source .venv/bin/activate # or .venv\Scripts\activate on Windows
pip install -r requirements.txt
python run.py
```
*Note: In local mode without PostgreSQL/Redis, Fittr automatically uses SQLite and local background threading for CV tasks, ensuring 100% functionality without external services.*

#### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## 6. Running Tests

Run the test suite using pytest:

```bash
cd backend
pytest -v
```
