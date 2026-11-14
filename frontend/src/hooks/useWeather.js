import { useState, useEffect, useCallback } from "react";
import { weatherApi } from "../lib/api";

export function useWeather() {
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchWeather = useCallback(async (lat, lon) => {
    setLoading(true);
    setError(null);
    try {
      const data = await weatherApi.getWeather(lat, lon);
      setWeather(data);
    } catch (err) {
      setError(err.message || "Failed to load weather");
      // Fallback pleasant weather default so UI never breaks
      setWeather({
        temperature: 21.0,
        condition: "Pleasant",
        description: "Clear sky",
        wind_speed_kmh: 8.0,
        precipitation_mm: 0.0,
        advice: "Comfortable light layers • Breathable cotton",
        location: "Local Area",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeather(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          // If user denies or geolocation fails, use default coordinates
          fetchWeather(40.7128, -74.0060);
        },
        { timeout: 6000 }
      );
    } else {
      fetchWeather(40.7128, -74.0060);
    }
  }, [fetchWeather]);

  return {
    weather,
    loading,
    error,
    refresh: () => fetchWeather(),
  };
}

