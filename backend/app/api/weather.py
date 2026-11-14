from flask import Blueprint, request, jsonify, current_app
import requests

weather_bp = Blueprint("weather", __name__, url_prefix="/api/weather")

def get_clothing_advice(temp_c: float, is_raining: bool, wind_kmh: float) -> str:
    """Synthesizes human-readable clothing advice for minimalist UI display."""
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

@weather_bp.route("", methods=["GET"])
def get_weather():
    """
    Server-side proxy for weather data to keep API keys secure on the server.
    Accepts latitude and longitude; defaults to New York (40.7128, -74.0060) if not specified.
    """
    try:
        lat = float(request.args.get("lat", 40.7128))
        lon = float(request.args.get("lon", -74.0060))
    except ValueError:
        return jsonify({
            "error": {
                "code": "INVALID_COORDINATES",
                "message": "Latitude and longitude must be valid floating point numbers."
            }
        }), 400

    api_key = current_app.config.get("WEATHER_API_KEY")
    provider = current_app.config.get("WEATHER_API_PROVIDER", "open-meteo")

    # If OpenWeatherMap key is configured, use OpenWeatherMap
    if provider == "openweathermap" and api_key:
        try:
            url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={api_key}&units=metric"
            resp = requests.get(url, timeout=5)
            if resp.ok:
                data = resp.json()
                temp_c = data["main"]["temp"]
                condition = data["weather"][0]["main"]
                desc = data["weather"][0]["description"].title()
                wind_kmh = data.get("wind", {}).get("speed", 0) * 3.6
                is_rain = "rain" in condition.lower() or "drizzle" in condition.lower()

                return jsonify({
                    "temperature": round(temp_c, 1),
                    "condition": condition,
                    "description": desc,
                    "wind_speed_kmh": round(wind_kmh, 1),
                    "rain_probability": 0.8 if is_rain else 0.0,
                    "advice": get_clothing_advice(temp_c, is_rain, wind_kmh),
                    "location": data.get("name", "Current Location"),
                }), 200
        except Exception as e:
            current_app.logger.warning(f"OpenWeatherMap request failed: {e}. Falling back to Open-Meteo.")

    # Default Open-Meteo (open public API, no key required, high reliability)
    try:
        url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,precipitation,weather_code,wind_speed_10m"
        resp = requests.get(url, timeout=5)
        if resp.ok:
            data = resp.json()
            current = data.get("current", {})
            temp_c = current.get("temperature_2m", 21.0)
            precip = current.get("precipitation", 0.0)
            wind_kmh = current.get("wind_speed_10m", 10.0)
            code = current.get("weather_code", 0)

            # WMO Weather interpretation codes
            # 0: Clear sky; 1, 2, 3: Mainly clear, partly cloudy, overcast; 45, 48: Fog
            # 51..67: Drizzle / Rain; 71..77: Snow; 80..82: Showers
            if code == 0:
                condition = "Clear"
                desc = "Clear Sky"
            elif code in (1, 2):
                condition = "Partly Cloudy"
                desc = "Scattered Clouds"
            elif code == 3:
                condition = "Overcast"
                desc = "Overcast"
            elif code in (51, 53, 55, 61, 63, 65, 80, 81, 82):
                condition = "Rain"
                desc = "Light to Moderate Rain"
            elif code in (71, 73, 75):
                condition = "Snow"
                desc = "Snow Showers"
            elif code in (95, 96, 99):
                condition = "Thunderstorm"
                desc = "Thunderstorm"
            else:
                condition = "Pleasant"
                desc = "Fair Conditions"

            is_rain = precip > 0.1 or "Rain" in condition or "Snow" in condition
            return jsonify({
                "temperature": round(temp_c, 1),
                "condition": condition,
                "description": desc,
                "wind_speed_kmh": round(wind_kmh, 1),
                "precipitation_mm": precip,
                "advice": get_clothing_advice(temp_c, is_rain, wind_kmh),
                "location": f"Coordinates ({lat:.2f}, {lon:.2f})",
            }), 200

    except Exception as e:
        current_app.logger.error(f"Weather proxy error: {e}")

    # Fallback default response in case network is unreachable
    return jsonify({
        "temperature": 21.5,
        "condition": "Mild",
        "description": "Clear & Calm",
        "wind_speed_kmh": 8.0,
        "precipitation_mm": 0.0,
        "advice": get_clothing_advice(21.5, False, 8.0),
        "location": "Default Location",
    }), 200

