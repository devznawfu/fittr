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
    <div className="py-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-[#3B322C]">Weather location</span>
          <p className="text-[11px] text-[#3B322C]/60 mt-0.5">
            {saved
              ? `Using ${placeLabel(saved)} for weather and outfits.`
              : "Using your device's location when your browser allows it."}
          </p>
        </div>
        {saved && (
          <button
            type="button"
            disabled={busy}
            onClick={() => save(null)}
            className="min-h-[44px] text-xs text-[#3B322C] font-medium underline text-left sm:text-right"
          >
            Use device location instead
          </button>
        )}
      </div>

      <form onSubmit={search} className="flex gap-2">
        <label htmlFor="city-search" className="sr-only">
          Search for your city
        </label>
        <input
          id="city-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={saved ? "Change city, e.g. Cebu City" : "Set a city, e.g. Cebu City"}
          className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#F9F6F0] border border-[#3B322C]/20 text-xs text-[#3B322C] focus:outline-none focus:border-[#3B322C]"
        />
        <button
          type="submit"
          disabled={busy}
          className="min-h-[44px] px-4 rounded-lg bg-[#3B322C] text-[#F9F6F0] text-xs font-semibold disabled:opacity-60"
        >
          {busy ? "..." : "Search"}
        </button>
      </form>

      <div aria-live="polite">
        {error && <p className="text-[11px] text-[#3B322C] font-semibold">{error}</p>}
        {message && <p className="text-[11px] text-[#3B322C]">✓ {message}</p>}
        {results && results.length === 0 && (
          <p className="text-[11px] text-[#3B322C]/70">No cities found for &ldquo;{query}&rdquo;. Try a different spelling.</p>
        )}
      </div>

      {results && results.length > 0 && (
        <ul className="border border-[#3B322C]/15 rounded-lg divide-y divide-[#3B322C]/10 bg-[#F9F6F0]">
          {results.map((place) => (
            <li key={`${place.latitude},${place.longitude}`}>
              <button
                type="button"
                disabled={busy}
                onClick={() => save(place)}
                className="w-full min-h-[44px] px-3 text-left text-xs text-[#3B322C] hover:bg-[#F2ECE0]"
              >
                <span className="font-semibold">{place.name}</span>
                <span className="text-[#3B322C]/60">
                  {[place.admin1, place.country].filter(Boolean).length > 0 &&
                    ` · ${[place.admin1, place.country].filter(Boolean).join(", ")}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
