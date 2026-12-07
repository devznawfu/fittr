import { useEffect, useState } from "react";

// Display preferences set on the YOU page. They only change how this browser
// shows things, so they live in localStorage, not on the server.
//   fahrenheit: show temperatures in °F (the API and the engine stay in °C)
//   calm:       less paper grain and no tilt (CLAUDE.md section 3, item 5)
//   buzz:       vibrate when the guided camera takes the photo
//   sound:      quiet UI sounds (Phase 6); calm mode mutes them too
//   issueFx:    how Shuffle turns to the next issue on Today: "turn" (page
//               turn), "print" (print run) or "paste" (paste-up). Temporary,
//               until the team picks one.
const KEY = "fittr_prefs";
export const DEFAULT_PREFS = { fahrenheit: false, calm: false, buzz: true, sound: true, issueFx: "turn" };

const listeners = new Set();

export function readPrefs() {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(window.localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function setPref(name, value) {
  const next = { ...readPrefs(), [name]: value };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode or storage full: the change still applies until reload.
  }
  listeners.forEach((fn) => fn(next));
}

export function usePrefs() {
  // Defaults on the first render so server and client markup match.
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  useEffect(() => {
    setPrefs(readPrefs());
    listeners.add(setPrefs);
    return () => listeners.delete(setPrefs);
  }, []);
  return prefs;
}

/** "24°C" or "75°F". Input is always °C (WeatherContext.temperature). */
export function formatTemp(celsius, fahrenheit) {
  if (typeof celsius !== "number" || Number.isNaN(celsius)) return "";
  return fahrenheit ? `${Math.round((celsius * 9) / 5 + 32)}°F` : `${Math.round(celsius)}°C`;
}

export function useTemp() {
  const { fahrenheit } = usePrefs();
  return (celsius) => formatTemp(celsius, fahrenheit);
}
