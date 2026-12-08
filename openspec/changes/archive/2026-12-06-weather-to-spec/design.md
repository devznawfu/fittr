# Design

## WeatherContext

| Field | Type | Source |
|---|---|---|
| `temperature` | float, 1 dp | `current.temperature_2m` |
| `condition` | str | WMO lookup of `current.weather_code` |
| `description` | str | short human text for the condition |
| `precipitation_mm` | float | `current.precipitation` |
| `is_raining` | bool | `precipitation_mm > 0.1` or condition in {Drizzle, Rain, Snow, Thunderstorm} |
| `wind_speed_kmh` | float, 1 dp | `current.wind_speed_10m` |
| `advice` | str | rule table (display only) |
| `location` | str | saved city name, else "Current location" |
| `latitude`, `longitude` | float | the rounded request coordinates |
| `fetched_at` | ISO-8601 UTC | when we called the provider |
| `is_stale` | bool | true only when serving the last-known copy after an upstream failure |
| `source` | str | `open-meteo` or `openweathermap` |

## Location resolution (one function, used by both endpoints)

1. `lat` and `lon` query/body params, if given (both or neither; finite; in range)
2. `users.home_location`
3. otherwise `400 LOCATION_REQUIRED`

The frontend sends coordinates only when the user has no saved city, so a saved city always wins.

## Cache

`app/services/cache.py` exposes `get`/`set` with TTL. `CACHE_BACKEND=redis` uses Redis (`REDIS_URL`); anything else uses a thread-safe in-memory dict. A Redis error is logged and treated as a miss, so the cache can never break a request.

Keys: `weather:v1:<provider>:<lat2>:<lon2>` (600 s) and `weather:last:v1:<provider>:<lat2>:<lon2>` (24 h). The `location` label is applied after the cache, so one cached reading serves every name for those coordinates.

## Errors

| Situation | Status | Code |
|---|---|---|
| No coordinates and no saved city | 400 | `LOCATION_REQUIRED` |
| Bad / out-of-range / half-given coordinates | 400 | `INVALID_COORDINATES` |
| Geocode query shorter than 2 chars | 400 | `INVALID_QUERY` |
| Provider timeout / 5xx / bad JSON, no last-known copy | 502 | `WEATHER_UNAVAILABLE` |
| Geocoding provider failure | 502 | `GEOCODING_UNAVAILABLE` |

## Adding columns

`_add_missing_columns()` compares each model table with the live table (SQLAlchemy inspector) and runs `ALTER TABLE ... ADD COLUMN` for nullable columns that are missing. On Postgres it runs inside the existing advisory-lock transaction. This replaces the SQLite-only auto-migration block.

## Tests

An autouse fixture stubs the provider (`requests.get` in the weather service) with a fixed Open-Meteo response, so no test touches the network. Tests override it per case.
