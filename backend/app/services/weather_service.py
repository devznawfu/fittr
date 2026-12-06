"""
Open-Meteo integration (External API #2), behind the hub.

The browser never calls Open-Meteo. Every weather request goes:
  browser -> /api/weather (JWT) -> resolve_location() -> get_current_weather()
          -> cache (10 min per rounded coordinate) -> Open-Meteo (5 s timeout)
and comes back as ONE WeatherContext shape (app/schemas/weather.py), using the
data mapping in CLAUDE.md section 7.2.

Rule from section 7.2: never invent weather. With no location we say so
(LOCATION_REQUIRED); when the provider fails we serve the last-known reading
marked is_stale, otherwise WEATHER_UNAVAILABLE.
"""
import logging
import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import requests
from flask import current_app

from app.schemas.weather import GeocodeResult, WeatherContext
from app.services.cache import cache

logger = logging.getLogger("fittr.weather")

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
OPENWEATHERMAP_URL = "https://api.openweathermap.org/data/2.5/weather"

PROVIDER_TIMEOUT_SECONDS = 5
FRESH_TTL_SECONDS = 10 * 60          # serve without calling the provider
LAST_KNOWN_TTL_SECONDS = 24 * 3600   # fallback when the provider is down

RAINY_CONDITIONS = {"Drizzle", "Rain", "Snow", "Thunderstorm"}


class WeatherError(Exception):
    """A weather failure, already mapped to an API status and error code."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


# ---------------------------------------------------------------------------
# Value transformations (section 7.2)
# ---------------------------------------------------------------------------

_WMO_DESCRIPTION_OVERRIDES = {
    48: "Rime fog",
    56: "Freezing drizzle", 57: "Freezing drizzle",
    66: "Freezing rain", 67: "Freezing rain",
    80: "Rain showers", 81: "Rain showers", 82: "Violent rain showers",
    85: "Snow showers", 86: "Snow showers",
    96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
}

_CONDITION_DESCRIPTIONS = {
    "Clear": "Clear sky",
    "Partly Cloudy": "Partly cloudy",
    "Overcast": "Overcast",
    "Fog": "Fog",
    "Drizzle": "Drizzle",
    "Rain": "Rain",
    "Snow": "Snow",
    "Thunderstorm": "Thunderstorm",
    "Fair": "Fair",
}


def wmo_condition(code: Optional[int]) -> str:
    """Translate a WMO weather code via lookup (CLAUDE.md section 7.2)."""
    if code is None:
        return "Fair"
    code = int(code)
    if code == 0:
        return "Clear"
    if code in (1, 2):
        return "Partly Cloudy"
    if code == 3:
        return "Overcast"
    if code in (45, 48):
        return "Fog"
    if 51 <= code <= 57:
        return "Drizzle"
    if 61 <= code <= 67 or 80 <= code <= 82:
        return "Rain"
    if 71 <= code <= 77 or code in (85, 86):
        return "Snow"
    if 95 <= code <= 99:
        return "Thunderstorm"
    return "Fair"


def wmo_description(code: Optional[int], condition: str) -> str:
    if code is not None and int(code) in _WMO_DESCRIPTION_OVERRIDES:
        return _WMO_DESCRIPTION_OVERRIDES[int(code)]
    return _CONDITION_DESCRIPTIONS.get(condition, condition)


def derive_is_raining(precipitation_mm: float, condition: str) -> bool:
    """The engine reads THIS, not a guessed probability."""
    return precipitation_mm > 0.1 or condition in RAINY_CONDITIONS


def clothing_advice(temp_c: float, is_raining: bool, wind_kmh: float) -> str:
    """Rule table for the display-only `advice` field."""
    advice = []
    if temp_c > 26:
        advice.append("Light, breathable fabrics (cotton or linen)")
    elif temp_c > 20:
        advice.append("Comfortable short or light long sleeves")
    elif temp_c > 14:
        advice.append("Light layers, sweater or overshirt")
    elif temp_c > 8:
        advice.append("Medium jacket, knitwear, and sturdy pants")
    else:
        advice.append("Heavy outerwear, thermal layers, and warm boots")

    if is_raining:
        advice.append("Water-resistant outer layer or umbrella essential")
    elif wind_kmh > 25:
        advice.append("Wind-breaking layer recommended")
    return " • ".join(advice)


def _reading(temperature, condition, description, precipitation_mm, wind_kmh,
             lat, lon, source) -> Dict[str, Any]:
    """Builds the location-independent part of a WeatherContext (what we cache)."""
    temperature = round(float(temperature), 1)
    precipitation_mm = round(float(precipitation_mm), 1)
    wind_kmh = round(float(wind_kmh), 1)
    is_raining = derive_is_raining(precipitation_mm, condition)
    return {
        "temperature": temperature,
        "condition": condition,
        "description": description,
        "precipitation_mm": precipitation_mm,
        "is_raining": is_raining,
        "wind_speed_kmh": wind_kmh,
        "advice": clothing_advice(temperature, is_raining, wind_kmh),
        "latitude": lat,
        "longitude": lon,
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": source,
    }


def map_open_meteo(payload: Dict[str, Any], lat: float, lon: float) -> Dict[str, Any]:
    """Structural: flatten `current {...}`; value: round, lookup, derive."""
    current = payload["current"]
    code = current.get("weather_code")
    condition = wmo_condition(code)
    return _reading(
        temperature=current["temperature_2m"],
        condition=condition,
        description=wmo_description(code, condition),
        precipitation_mm=current.get("precipitation") or 0.0,
        wind_kmh=current.get("wind_speed_10m") or 0.0,
        lat=lat, lon=lon, source="open-meteo",
    )


def _owm_condition(owm_id: int) -> str:
    if 200 <= owm_id < 300:
        return "Thunderstorm"
    if 300 <= owm_id < 400:
        return "Drizzle"
    if 500 <= owm_id < 600:
        return "Rain"
    if 600 <= owm_id < 700:
        return "Snow"
    if owm_id in (701, 741):
        return "Fog"
    if owm_id == 800:
        return "Clear"
    if owm_id in (801, 802):
        return "Partly Cloudy"
    if owm_id in (803, 804):
        return "Overcast"
    return "Fair"


def map_openweathermap(payload: Dict[str, Any], lat: float, lon: float) -> Dict[str, Any]:
    """Optional alternate provider, mapped to the SAME WeatherContext."""
    condition = _owm_condition(int(payload["weather"][0]["id"]))
    precipitation = (payload.get("rain") or {}).get("1h", 0.0) + (payload.get("snow") or {}).get("1h", 0.0)
    return _reading(
        temperature=payload["main"]["temp"],
        condition=condition,
        description=_CONDITION_DESCRIPTIONS.get(condition, condition),
        precipitation_mm=precipitation,
        wind_kmh=float((payload.get("wind") or {}).get("speed", 0.0)) * 3.6,  # m/s -> km/h
        lat=lat, lon=lon, source="openweathermap",
    )


# ---------------------------------------------------------------------------
# Location resolution: request coordinates > saved city > ask the user
# ---------------------------------------------------------------------------

def _parse_coord(raw: Any, low: float, high: float) -> float:
    value = float(raw)
    if not math.isfinite(value) or not (low <= value <= high):
        raise ValueError
    return value


def resolve_location(lat_raw: Any, lon_raw: Any, user) -> Tuple[float, float, str]:
    """Returns (lat, lon, location_label) or raises WeatherError. Never guesses."""
    has_lat = lat_raw not in (None, "")
    has_lon = lon_raw not in (None, "")
    if has_lat or has_lon:
        if not (has_lat and has_lon):
            raise WeatherError(400, "INVALID_COORDINATES", "Send both lat and lon, or neither.")
        try:
            return _parse_coord(lat_raw, -90, 90), _parse_coord(lon_raw, -180, 180), "Current location"
        except (TypeError, ValueError):
            raise WeatherError(
                400, "INVALID_COORDINATES",
                "lat must be between -90 and 90 and lon between -180 and 180.",
            )

    saved = getattr(user, "home_location", None)
    if saved:
        return float(saved["latitude"]), float(saved["longitude"]), saved["name"]

    raise WeatherError(
        400, "LOCATION_REQUIRED",
        "We don't know where you are. Allow location access, or set your city in Settings.",
    )


# ---------------------------------------------------------------------------
# Current weather: cache -> provider -> last-known -> error
# ---------------------------------------------------------------------------

def _provider() -> str:
    configured = current_app.config.get("WEATHER_API_PROVIDER", "open-meteo")
    if configured == "openweathermap" and current_app.config.get("WEATHER_API_KEY"):
        return "openweathermap"
    return "open-meteo"


def _fetch(provider: str, lat: float, lon: float) -> Dict[str, Any]:
    try:
        if provider == "openweathermap":
            res = requests.get(
                OPENWEATHERMAP_URL,
                params={"lat": lat, "lon": lon, "units": "metric",
                        "appid": current_app.config["WEATHER_API_KEY"]},
                timeout=PROVIDER_TIMEOUT_SECONDS,
            )
        else:
            res = requests.get(
                OPEN_METEO_URL,
                params={"latitude": lat, "longitude": lon,
                        "current": "temperature_2m,precipitation,weather_code,wind_speed_10m"},
                timeout=PROVIDER_TIMEOUT_SECONDS,
            )
        if res.status_code != 200:
            raise ValueError(f"HTTP {res.status_code}")
        payload = res.json()
        if provider == "openweathermap":
            return map_openweathermap(payload, lat, lon)
        return map_open_meteo(payload, lat, lon)
    except (requests.RequestException, ValueError, KeyError, TypeError, IndexError) as exc:
        logger.warning(f"Weather provider {provider} failed: {type(exc).__name__}: {exc}")
        raise WeatherError(502, "WEATHER_UNAVAILABLE", "Weather service is unavailable right now.")


def get_current_weather(lat: float, lon: float, location_label: str) -> Dict[str, Any]:
    """Returns a WeatherContext dict for the (rounded) coordinates."""
    provider = _provider()
    lat2, lon2 = round(lat, 2), round(lon, 2)
    suffix = f"{provider}:{lat2:.2f}:{lon2:.2f}"
    fresh_key, last_key = f"weather:v1:{suffix}", f"weather:last:v1:{suffix}"

    reading = cache.get(fresh_key)
    is_stale = False
    if reading is None:
        try:
            reading = _fetch(provider, lat2, lon2)
            cache.set(fresh_key, reading, FRESH_TTL_SECONDS)
            cache.set(last_key, reading, LAST_KNOWN_TTL_SECONDS)
        except WeatherError:
            reading = cache.get(last_key)
            if reading is None:
                raise
            is_stale = True

    context = WeatherContext(**reading, location=location_label, is_stale=is_stale)
    return context.model_dump()


# ---------------------------------------------------------------------------
# Geocoding (manual-city fallback in Settings)
# ---------------------------------------------------------------------------

def geocode(query: str) -> List[Dict[str, Any]]:
    query = (query or "").strip()
    if len(query) < 2 or len(query) > 100:
        raise WeatherError(400, "INVALID_QUERY", "Type at least 2 characters of a city name.")
    try:
        res = requests.get(
            OPEN_METEO_GEOCODING_URL,
            params={"name": query, "count": 5, "language": "en", "format": "json"},
            timeout=PROVIDER_TIMEOUT_SECONDS,
        )
        if res.status_code != 200:
            raise ValueError(f"HTTP {res.status_code}")
        results = res.json().get("results") or []  # no matches -> key is absent
        return [
            GeocodeResult(
                name=r["name"], country=r.get("country"), admin1=r.get("admin1"),
                latitude=r["latitude"], longitude=r["longitude"],
            ).model_dump()
            for r in results
        ]
    except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
        logger.warning(f"Geocoding failed: {type(exc).__name__}: {exc}")
        raise WeatherError(502, "GEOCODING_UNAVAILABLE", "City search is unavailable right now.")
