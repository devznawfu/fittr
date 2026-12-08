# Tasks

## 1. Backend

- [x] 1.1 Add missing nullable columns on startup for Postgres and SQLite; `users.home_location` + `PATCH /api/users/me`
- [x] 1.2 `WeatherContext` schema, weather service with the section 7.2 mapping, OpenWeatherMap mapped to the same shape
- [x] 1.3 Cache (Redis / in-memory), 10-min fresh + 24 h last-known
- [x] 1.4 `/api/weather`: JWT, location resolution, no New York, no invented weather; `/api/weather/geocode`
- [x] 1.5 `/generate` fetches weather server-side; engine and capsule read `is_raining`

## 2. Frontend

- [x] 2.1 `useWeather` + `WeatherChip`: honest states, no defaults
- [x] 2.2 Roulette sends coordinates, not weather; capsule uses `is_raining`
- [x] 2.3 Settings: "Weather location" with city search, replacing the fake toggle

## 3. Verification and docs

- [x] 3.1 `pytest` green, `npm run build` green, Docker smoke test
- [x] 3.2 CLAUDE.md sections 5 and 6, COLLABORATORS.md status, compose `CACHE_BACKEND`
