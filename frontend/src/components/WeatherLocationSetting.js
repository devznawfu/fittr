import React, { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { userApi, weatherApi } from "../lib/api";

function placeLabel(place) {
  return [place.name, place.admin1, place.country].filter(Boolean).join(", ");
}

// Manual-city fallback (CLAUDE.md section 6): search with Open-Meteo Geocoding
// (through our API) and save the pick on the user. A saved city is always
// used instead of the device's location.
export default function WeatherLocationSetting() {
  const { user, updateUser } = useAuth();
  const saved = user?.home_location || null;

  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null); // null = not searched yet
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const search = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    if (query.trim().length < 2) {
      setError("Type at least 2 letters of your city.");
      return;
    }
    setBusy(true);
    try {
      setResults(await weatherApi.geocode(query.trim()));
    } catch (err) {
      setError(err.message || "City search failed.");
    } finally {
      setBusy(false);
    }
  };

  const save = async (place) => {
    setBusy(true);
    setError("");
    try {
      const res = await userApi.updateMe({ home_location: place });
      updateUser(res.user);
      setResults(null);
      setQuery("");
      setMessage(place ? `Weather now uses ${placeLabel(place)}.` : "Weather now uses your device's location.");
    } catch (err) {
      setError(err.message || "Couldn't save your city.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="weather" aria-labelledby="weather-title" className="mt-5 scroll-mt-6">
      <h2 id="weather-title" className="text-[11px] font-bold uppercase">
        Weather spot
      </h2>
      <p className="text-xs mt-1">
        {saved ? (
          <>
            Using <b>{placeLabel(saved)}</b> for weather and outfits.
          </>
        ) : (
          "Using your device's location when the browser allows it."
        )}
      </p>

      <form onSubmit={search} className="flex gap-2 mt-2">
        <label htmlFor="city-search" className="sr-only">
          Search for your city
        </label>
        <input
          id="city-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={saved ? "Change city, e.g. Cebu City" : "Set a city, e.g. Cebu City"}
          className="zine-input flex-1"
        />
        <button type="submit" disabled={busy} className="zine-btn zine-btn-ink">
          {busy ? "..." : "Search"}
        </button>
      </form>

      <div aria-live="polite" className="text-[11px] mt-1">
        {error && <p className="font-bold">✕ {error}</p>}
        {message && <p>✓ {message}</p>}
        {results && results.length === 0 && <p>No cities found for &ldquo;{query}&rdquo;. Try a different spelling.</p>}
      </div>

      {results && results.length > 0 && (
        <ul className="mt-2 border-2 border-zine-ink bg-zine-card">
          {results.map((place) => (
            <li key={`${place.latitude},${place.longitude}`} className="zine-row last:border-b-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => save(place)}
                className="w-full min-h-[44px] px-3 text-left text-xs hover:bg-zine-paper-light"
              >
                <b>{place.name}</b>
                {[place.admin1, place.country].filter(Boolean).length > 0 &&
                  ` · ${[place.admin1, place.country].filter(Boolean).join(", ")}`}
              </button>
            </li>
          ))}
        </ul>
      )}

      {saved && (
        <button type="button" disabled={busy} onClick={() => save(null)} className="min-h-[44px] text-[11px] underline">
          Use my device&apos;s location instead
        </button>
      )}
    </section>
  );
}
