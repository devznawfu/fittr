# Proposal

## Why

Open-Meteo is External API #2, one of the four things we defend, but the current integration breaks the spec (CLAUDE.md sections 2.3, 6, 7.2 and 11) in ways a panel can find in one question. COLLABORATORS.md section 7 lists them:

- #7 `/api/weather` needs no login (an open proxy), has no cache and no geocoding, and maps Fog (and anything unknown) to "Pleasant"
- #8 the roulette page sends `rain_probability`, which our weather response never contains, so the engine never sees rain
- #13 with location denied, both frontend and backend silently use **New York**; when Open-Meteo fails, both return **made-up** "Pleasant / Clear sky" weather

The outfit generator also trusts whatever weather the browser sends.

## What Changes

- **One `WeatherContext` contract**, defined once (`app/schemas/weather.py`) and used by `/api/weather`, `/api/outfits/generate`, the stored `outfits.weather_context` and the engine. `rain_probability` is removed everywhere; the engine reads `is_raining`.
- **Section 7.2 mapping** in a weather service (`app/services/weather_service.py`): flatten `current`, round, full WMO lookup (Fog is Fog, unknown is Fair), derive `is_raining`.
- **JWT required** on `/api/weather` and the new `/api/weather/geocode`.
- **Cache** per (lat, lon rounded to 2 decimals) for 10 minutes: Redis in Docker, in-memory in dev. A last-known copy is kept for 24 h.
- **No invented weather.** Upstream failure returns the last-known value marked `is_stale: true`, otherwise `502 WEATHER_UNAVAILABLE`. No location returns `400 LOCATION_REQUIRED`. The New York defaults are deleted.
- **Geocoding**: `GET /api/weather/geocode?q=` proxies the Open-Meteo Geocoding API.
- **Saved city**: new `users.home_location` (`{name, country, admin1, latitude, longitude}`), set through `PATCH /api/users/me`. Location priority: saved city, then device coordinates, then `LOCATION_REQUIRED`.
- **Server-side weather in `/generate`**: the request carries `{occasion?, lat?, lon?}`; the server fetches the weather itself. A client-sent `weather` object is ignored.
- **Frontend**: honest weather states (loading, live, stale, needs a city, unavailable); a real "Weather location" setting with city search, replacing the fake geolocation toggle; roulette and capsule stop sending `rain_probability`.
- **Schema upkeep**: new nullable columns are added on startup for Postgres as well as SQLite (`create_all` never adds columns to existing tables).

## Out of scope

- The pgvector weather filter and the rest of the section 8 algorithm (Phase 3).
- The Measurement Units toggle in Settings (display only, unchanged).
- Reverse geocoding: device coordinates are labelled "Current location" (Open-Meteo has no reverse lookup).

## Impact

- **API contract:** `/api/weather` now needs a JWT and adds `is_raining`, `latitude`, `longitude`, `fetched_at`, `is_stale`, `source`. `/generate` takes optional `lat`/`lon` and ignores `weather`. Capsule forecast days use `is_raining` instead of `rain_probability`. `GET /api/users/me` adds `home_location`. Frontend updated in the same PR.
- **CLAUDE.md** section 5 (`users.home_location`) and section 6 (`/generate` body) are updated to match.
- **Docker:** backend gets `CACHE_BACKEND=redis`.
