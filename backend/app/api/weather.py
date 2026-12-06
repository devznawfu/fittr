from flask import Blueprint, request, jsonify, g

from app.core.middleware import jwt_required, rate_limit
from app.services.weather_service import (
    WeatherError,
    geocode,
    get_current_weather,
    resolve_location,
)

weather_bp = Blueprint("weather", __name__, url_prefix="/api/weather")


def _error(exc: WeatherError):
    return jsonify({"error": {"code": exc.code, "message": exc.message}}), exc.status


@weather_bp.route("", methods=["GET"])
@jwt_required
@rate_limit(max_requests=60, window_seconds=60)
def get_weather():
    """
    Proxied, cached Open-Meteo weather as one WeatherContext (CLAUDE.md 7.2).
    Location: ?lat=&lon= if given, else the user's saved city, else 400.
    """
    try:
        lat, lon, label = resolve_location(
            request.args.get("lat"), request.args.get("lon"), g.current_user
        )
        return jsonify(get_current_weather(lat, lon, label)), 200
    except WeatherError as exc:
        return _error(exc)


@weather_bp.route("/geocode", methods=["GET"])
@jwt_required
@rate_limit(max_requests=30, window_seconds=60)
def geocode_city():
    """City search for the manual-location setting: [{name, country, admin1, latitude, longitude}]."""
    try:
        return jsonify(geocode(request.args.get("q", ""))), 200
    except WeatherError as exc:
        return _error(exc)
