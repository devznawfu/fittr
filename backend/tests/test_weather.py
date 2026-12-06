import time

import pytest
import requests

from app.services import cache as cache_module
from tests.conftest import CEBU_LOCATION, FakeHTTPResponse, open_meteo_payload

MANILA = "lat=14.5995&lon=120.9842"


def test_weather_requires_login(client):
    assert client.get(f"/api/weather?{MANILA}").status_code == 401
    assert client.get("/api/weather/geocode?q=Cebu").status_code == 401


def test_weather_maps_open_meteo_to_weather_context(client, auth_headers, weather_stub):
    weather_stub.forecast = FakeHTTPResponse(200, open_meteo_payload(
        temperature=24.36, weather_code=45, precipitation=0.0, wind=9.84,
    ))
    res = client.get(f"/api/weather?{MANILA}", headers=auth_headers)
    assert res.status_code == 200
    data = res.get_json()

    # Structural: nested `current` flattened. Value: rounded, looked up, derived.
    assert data["temperature"] == 24.4
    assert data["condition"] == "Fog"                  # used to be "Pleasant"
    assert data["is_raining"] is False
    assert data["wind_speed_kmh"] == 9.8
    assert data["precipitation_mm"] == 0.0
    assert data["location"] == "Current location"
    assert data["latitude"] == 14.6 and data["longitude"] == 120.98
    assert data["source"] == "open-meteo"
    assert data["is_stale"] is False
    assert "rain_probability" not in data

    url, params = weather_stub.calls[0]
    assert url == "https://api.open-meteo.com/v1/forecast"
    assert params["latitude"] == 14.6 and params["longitude"] == 120.98


@pytest.mark.parametrize("code,condition", [
    (0, "Clear"), (1, "Partly Cloudy"), (2, "Partly Cloudy"), (3, "Overcast"),
    (45, "Fog"), (48, "Fog"), (51, "Drizzle"), (57, "Drizzle"), (61, "Rain"),
    (67, "Rain"), (80, "Rain"), (82, "Rain"), (71, "Snow"), (77, "Snow"),
    (85, "Snow"), (86, "Snow"), (95, "Thunderstorm"), (99, "Thunderstorm"), (4, "Fair"),
])
def test_wmo_lookup_table(client, auth_headers, weather_stub, code, condition):
    weather_stub.forecast = FakeHTTPResponse(200, open_meteo_payload(weather_code=code))
    data = client.get(f"/api/weather?{MANILA}", headers=auth_headers).get_json()
    assert data["condition"] == condition


@pytest.mark.parametrize("code,precip,expected", [
    (53, 0.0, True),    # drizzle with nothing measured yet: still raining
    (0, 0.2, True),     # clear code but measurable precipitation
    (0, 0.1, False),    # 0.1 mm is not > 0.1
    (45, 0.0, False),   # fog is not rain
])
def test_is_raining_derivation(client, auth_headers, weather_stub, code, precip, expected):
    weather_stub.forecast = FakeHTTPResponse(200, open_meteo_payload(weather_code=code, precipitation=precip))
    data = client.get(f"/api/weather?{MANILA}", headers=auth_headers).get_json()
    assert data["is_raining"] is expected


def test_no_location_and_no_saved_city_is_400_not_new_york(client, auth_headers, weather_stub):
    res = client.get("/api/weather", headers=auth_headers)
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "LOCATION_REQUIRED"
    assert weather_stub.calls == []


def test_saved_city_is_used_when_no_coordinates(client, auth_headers, weather_stub):
    client.patch("/api/users/me", headers=auth_headers, json={"home_location": CEBU_LOCATION})
    data = client.get("/api/weather", headers=auth_headers).get_json()
    assert data["location"] == "Cebu City"
    assert weather_stub.calls[0][1]["latitude"] == 10.32


@pytest.mark.parametrize("query", [
    "lat=abc&lon=1", "lat=91&lon=0", "lat=0&lon=181", "lat=nan&lon=0", "lat=10",
])
def test_invalid_coordinates(client, auth_headers, query):
    res = client.get(f"/api/weather?{query}", headers=auth_headers)
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "INVALID_COORDINATES"


def test_cache_hits_within_ten_minutes_per_rounded_coordinate(client, auth_headers, weather_stub, monkeypatch):
    client.get("/api/weather?lat=14.5995&lon=120.9842", headers=auth_headers)
    client.get("/api/weather?lat=14.6001&lon=120.9838", headers=auth_headers)  # rounds the same
    assert len(weather_stub.forecast_calls()) == 1

    # 11 minutes later the fresh entry has expired.
    real_time = time.time
    monkeypatch.setattr(cache_module.time, "time", lambda: real_time() + 11 * 60)
    client.get("/api/weather?lat=14.5995&lon=120.9842", headers=auth_headers)
    assert len(weather_stub.forecast_calls()) == 2


@pytest.mark.parametrize("failure", [
    requests.Timeout("timed out"),
    FakeHTTPResponse(503, {}),
    FakeHTTPResponse(200, {"unexpected": "shape"}),
], ids=["timeout", "upstream-5xx", "bad-payload"])
def test_provider_down_without_cache_is_502_not_fake_weather(client, auth_headers, weather_stub, failure):
    weather_stub.forecast = failure
    res = client.get(f"/api/weather?{MANILA}", headers=auth_headers)
    assert res.status_code == 502
    assert res.get_json()["error"]["code"] == "WEATHER_UNAVAILABLE"


def test_provider_down_serves_last_known_marked_stale(client, auth_headers, weather_stub, monkeypatch):
    first = client.get(f"/api/weather?{MANILA}", headers=auth_headers).get_json()

    real_time = time.time
    monkeypatch.setattr(cache_module.time, "time", lambda: real_time() + 11 * 60)
    weather_stub.forecast = requests.ConnectionError("down")
    res = client.get(f"/api/weather?{MANILA}", headers=auth_headers)
    assert res.status_code == 200
    data = res.get_json()
    assert data["is_stale"] is True
    assert data["temperature"] == first["temperature"]
    assert data["fetched_at"] == first["fetched_at"]


def test_openweathermap_maps_to_same_contract(client, auth_headers, weather_stub, monkeypatch):
    monkeypatch.setitem(client.application.config, "WEATHER_API_PROVIDER", "openweathermap")
    monkeypatch.setitem(client.application.config, "WEATHER_API_KEY", "owm-key")
    weather_stub.forecast = FakeHTTPResponse(200, {
        "weather": [{"id": 741, "main": "Fog"}], "main": {"temp": 12.04},
        "wind": {"speed": 5.0}, "rain": {"1h": 0.4},
    })
    data = client.get(f"/api/weather?{MANILA}", headers=auth_headers).get_json()
    assert data["source"] == "openweathermap"
    assert data["condition"] == "Fog"
    assert data["wind_speed_kmh"] == 18.0
    assert data["is_raining"] is True   # 0.4 mm measured
    assert weather_stub.calls[0][1]["appid"] == "owm-key"


def test_geocode_maps_results(client, auth_headers, weather_stub):
    weather_stub.geocode = FakeHTTPResponse(200, {"results": [
        {"id": 1, "name": "Cebu City", "country": "Philippines", "admin1": "Central Visayas",
         "latitude": 10.31672, "longitude": 123.89071, "population": 922611},
    ]})
    res = client.get("/api/weather/geocode?q=Cebu", headers=auth_headers)
    assert res.status_code == 200
    assert res.get_json() == [CEBU_LOCATION]
    assert weather_stub.calls[0][1]["name"] == "Cebu"


def test_geocode_no_matches_is_empty_list(client, auth_headers, weather_stub):
    weather_stub.geocode = FakeHTTPResponse(200, {"generationtime_ms": 0.1})
    assert client.get("/api/weather/geocode?q=Zzzzqx", headers=auth_headers).get_json() == []


def test_geocode_validation_and_upstream_failure(client, auth_headers, weather_stub):
    res = client.get("/api/weather/geocode?q=C", headers=auth_headers)
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "INVALID_QUERY"

    weather_stub.geocode = requests.Timeout("slow")
    res = client.get("/api/weather/geocode?q=Cebu", headers=auth_headers)
    assert res.status_code == 502
    assert res.get_json()["error"]["code"] == "GEOCODING_UNAVAILABLE"


def test_redis_outage_is_a_cache_miss_not_an_error():
    from app.services.cache import RedisCache

    broken = RedisCache("redis://127.0.0.1:1/0")   # nothing listens on port 1
    broken.set("k", {"a": 1}, 60)                   # must not raise
    assert broken.get("k") is None
