import { useState, useEffect, useCallback } from "react";
import { weatherApi } from "../lib/api";
import { useAuth } from "./useAuth";

// Never invents weather (CLAUDE.md section 7.2). Location priority:
//   1. the city saved in Settings (user.home_location)
//   2. the device's location, if the browser allows it
//   3. otherwise error LOCATION_REQUIRED, so the UI can ask for a city
export const LOCATION_REQUIRED = "LOCATION_REQUIRED";

function getDeviceCoords() {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null), // denied, unavailable or timed out: no guessing
      { timeout: 8000, maximumAge: 10 * 60 * 1000 }
    );
  });
}

function toError(err) {
  return { code: err?.code || "WEATHER_UNAVAILABLE", message: err?.message || "Weather is unavailable." };
}

export function useWeather() {
  const { user, loading: authLoading } = useAuth();
  const savedCity = user?.home_location || null;
  // Re-run only when the saved city actually changes.
  const savedKey = savedCity ? `${savedCity.latitude},${savedCity.longitude}` : "";

  const [state, setState] = useState({ weather: null, loading: true, error: null, coords: null });

  const load = useCallback(async () => {
    if (!user) {
      setState({ weather: null, loading: false, error: null, coords: null });
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));

    let coords = null;
    if (!savedKey) {
      coords = await getDeviceCoords();
      if (!coords) {
        setState({
          weather: null,
          loading: false,
          coords: null,
          error: {
            code: LOCATION_REQUIRED,
            message: "Location is off. Set your city in Settings to get the weather.",
          },
        });
        return;
      }
    }

    try {
      const weather = coords
        ? await weatherApi.getWeather(coords.lat, coords.lon)
        : await weatherApi.getWeather();
      setState({ weather, loading: false, error: null, coords });
    } catch (err) {
      setState({ weather: null, loading: false, error: toError(err), coords });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(user), savedKey]);

  useEffect(() => {
    if (authLoading) return;
    load();
  }, [authLoading, load]);

  return { ...state, savedCity, refresh: load };
}
