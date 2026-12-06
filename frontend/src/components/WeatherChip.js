import React from "react";
import Link from "next/link";
import { useWeather, LOCATION_REQUIRED } from "../hooks/useWeather";

function timeLabel(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

const BOX = "p-4 rounded-xl bg-[#F2ECE0]/70 border border-[#3B322C]/10 text-xs text-[#3B322C]";

// Fetches its own weather. Pages that also need the weather (roulette) call
// useWeather() once and render <WeatherChipView state={...} /> instead.
export default function WeatherChip({ compact = false }) {
  const state = useWeather();
  return <WeatherChipView state={state} compact={compact} />;
}

// Shows real weather or says plainly why it can't. Never shows made-up weather.
export function WeatherChipView({ state, compact = false }) {
  const { weather, loading, error, refresh } = state;

  if (loading) {
    return (
      <div role="status" className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-[#F2ECE0] text-[#3B322C]/60 text-xs border border-[#3B322C]/10">
        <span className="w-1.5 h-1.5 rounded-full bg-[#85A389] animate-pulse" aria-hidden="true"></span>
        <span>Checking the weather...</span>
      </div>
    );
  }

  if (error) {
    const needsCity = error.code === LOCATION_REQUIRED;
    return (
      <div role="status" aria-live="polite" className={`${BOX} flex flex-col sm:flex-row sm:items-center justify-between gap-2`}>
        <span>
          <span className="font-semibold">{needsCity ? "Weather needs a location." : "Weather is unavailable right now."}</span>{" "}
          <span className="text-[#3B322C]/70">
            {needsCity
              ? "Allow location access, or pick your city."
              : "Outfits need the weather, so Mix will wait until it's back."}
          </span>
        </span>
        {needsCity ? (
          <Link href="/account?tab=settings" className="min-h-[44px] inline-flex items-center font-semibold underline shrink-0">
            Set your city &rarr;
          </Link>
        ) : (
          <button type="button" onClick={refresh} className="min-h-[44px] font-semibold underline shrink-0">
            Try again
          </button>
        )}
      </div>
    );
  }

  if (!weather) return null;

  const { temperature, condition, description, advice, location, fetched_at, is_stale } = weather;
  const freshness = is_stale
    ? `Offline: showing the last reading from ${timeLabel(fetched_at)}`
    : `${location} · updated ${timeLabel(fetched_at)}`;

  if (compact) {
    return (
      <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-[#F2ECE0] text-[#3B322C] text-xs border border-[#3B322C]/10">
        <span className="font-semibold">{Math.round(temperature)}°C</span>
        <span className="text-[#3B322C]/60" aria-hidden="true">•</span>
        <span className="text-[#3B322C]/70">{condition}</span>
        {is_stale && <span className="text-[#3B322C]/60">(last reading)</span>}
      </div>
    );
  }

  return (
    <div className={`${BOX} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 rounded-lg bg-[#EAE0D0] flex items-center justify-center text-sm font-semibold">
          {Math.round(temperature)}°
        </div>
        <div>
          <div className="font-semibold">
            {condition}{" "}
            {description && description !== condition && (
              <span className="font-normal text-[#3B322C]/60">({description})</span>
            )}
          </div>
          <div className="text-[11px] text-[#3B322C]/70 mt-0.5">{advice}</div>
        </div>
      </div>
      <div className={`text-[11px] self-end sm:self-center ${is_stale ? "font-semibold" : "text-[#3B322C]/60"}`}>
        {freshness}
      </div>
    </div>
  );
}
