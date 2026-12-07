import React from "react";
import Link from "next/link";
import { LOCATION_REQUIRED } from "../../hooks/useWeather";
import { useTemp } from "../../lib/prefs";

function timeLabel(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

/**
 * Today's weather as a mustard tag, from the shared useWeather() state. Never
 * shows made-up weather: no location -> "set your city", provider down -> says
 * so, last-known reading -> labelled as such (CLAUDE.md section 7.2).
 */
export default function WeatherTag({ state, prefix = "" }) {
  const temp = useTemp();
  const { weather, loading, error, refresh } = state;

  if (loading) {
    return (
      <p role="status" className="zine-tag mt-3 opacity-80">
        checking the sky...
      </p>
    );
  }

  if (error) {
    const needsCity = error.code === LOCATION_REQUIRED;
    return (
      <div role="status" aria-live="polite" className="mt-3 flex flex-wrap items-center gap-2">
        <span className="zine-tag bg-zine-card">{needsCity ? "No location yet" : "Weather is down"}</span>
        {needsCity ? (
          <Link href="/account#weather" className="text-xs font-bold underline min-h-[44px] inline-flex items-center">
            Set your city &rarr;
          </Link>
        ) : (
          <button type="button" onClick={refresh} className="text-xs font-bold underline min-h-[44px]">
            Try again
          </button>
        )}
      </div>
    );
  }

  if (!weather) return null;

  const rain = weather.is_raining ? "Rain" : "No rain";
  return (
    <div className="mt-3">
      <p className="zine-tag">
        {prefix && <span>{prefix}</span>}
        <span>
          {temp(weather.temperature)} · {weather.condition} · {rain}
        </span>
      </p>
      <p className="zine-note text-[15px] mt-1 leading-snug">
        {weather.is_stale
          ? `offline: last reading from ${timeLabel(weather.fetched_at)}, ${weather.location}`
          : [weather.location, weather.advice].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
