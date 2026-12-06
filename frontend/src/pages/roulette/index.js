import React, { useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../../components/Layout";
import { WeatherChipView } from "../../components/WeatherChip";
import { useWeather, LOCATION_REQUIRED } from "../../hooks/useWeather";
import { outfitsApi } from "../../lib/api";

const OCCASIONS = [
  { id: "casual", label: "Casual Everyday" },
  { id: "smart casual", label: "Smart Casual / Work" },
  { id: "school", label: "Campus / Study" },
  { id: "formal", label: "Evening / Formal" },
  { id: "athletic", label: "Active / Sport" },
];

export default function RoulettePage() {
  const router = useRouter();
  const weatherState = useWeather();
  const { weather, coords, savedCity } = weatherState;

  const [occasion, setOccasion] = useState("casual");
  const [preferredColor, setPreferredColor] = useState("");
  const [mixing, setMixing] = useState(false);
  const [error, setError] = useState(null); // { message, code }

  const handleMix = async () => {
    setError(null);
    setMixing(true);

    try {
      // No weather in the request: the server fetches it. Coordinates are sent
      // only when there is no saved city.
      const location = !savedCity && coords ? { lat: coords.lat, lon: coords.lon } : {};
      const res = await outfitsApi.generateOutfit({
        occasion,
        preferred_color: preferredColor || null,
        ...location,
      });

      if (res.outfit?.id) {
        router.push(`/roulette/result/${res.outfit.id}`);
      } else {
        throw new Error("Outfit generator did not return an outfit ID.");
      }
    } catch (err) {
      setError({ message: err.message || "Couldn't mix an outfit. Please try again.", code: err.code });
      setMixing(false);
    }
  };

  const canMix = Boolean(weather) && !mixing;

  return (
    <Layout>
      <div className="max-w-xl mx-auto py-10 flex flex-col items-center text-center">
        {/* Subtitle */}
        <span className="text-xs uppercase tracking-widest text-[#85A389] font-semibold mb-2">
          Daily Generator
        </span>

        {/* Headline */}
        <h1 className="text-3xl sm:text-4xl font-semibold text-[#3B322C] mb-3">
          Outfit Roulette
        </h1>

        <p className="text-xs text-[#3B322C]/65 max-w-md mx-auto mb-8">
          The engine balances your local weather conditions, color theory harmony, and previous feedback signals to curate today&apos;s attire.
        </p>

        {/* Live Weather Context */}
        <div className="w-full mb-8">
          <WeatherChipView state={weatherState} />
        </div>

        {error && (
          <div role="alert" className="w-full mb-6 p-4 rounded-xl bg-[#E27D60]/10 border border-[#E27D60]/30 text-xs text-[#3B322C] text-center">
            <p className="font-semibold">{error.message}</p>
            <div className="mt-2">
              {error.code === LOCATION_REQUIRED ? (
                <Link href="/account?tab=settings" className="underline font-medium">
                  Set your city &rarr;
                </Link>
              ) : error.code === "INSUFFICIENT_ITEMS" ? (
                <Link href="/wardrobe/upload" className="underline font-medium">
                  Add garments to your closet &rarr;
                </Link>
              ) : null}
            </div>
          </div>
        )}

        {/* Parameters: Occasion Selector */}
        <div className="w-full bg-[#F2ECE0]/60 p-6 rounded-2xl border border-[#3B322C]/10 mb-10 text-left space-y-4">
          <label className="block text-xs font-semibold text-[#3B322C]">
            Occasion Context
          </label>
          <div className="flex flex-wrap gap-2">
            {OCCASIONS.map((occ) => (
              <button
                key={occ.id}
                type="button"
                onClick={() => setOccasion(occ.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs transition-colors border ${
                  occasion === occ.id
                    ? "bg-[#3B322C] text-[#F9F6F0] border-[#3B322C] font-medium"
                    : "bg-[#F9F6F0] text-[#3B322C]/70 border-[#3B322C]/15 hover:border-[#3B322C]/40"
                }`}
              >
                {occ.label}
              </button>
            ))}
          </div>
        </div>

        {/* Centered Composition for the "Mix" button */}
        <div className="relative py-6">
          <button
            type="button"
            disabled={!canMix}
            onClick={handleMix}
            aria-describedby={!weather ? "mix-needs-weather" : undefined}
            className={`relative group w-36 h-36 rounded-full flex flex-col items-center justify-center transition-all duration-300 border-2 ${
              mixing
                ? "bg-[#E27D60]/20 border-[#E27D60] cursor-wait"
                : !weather
                ? "bg-[#3B322C]/30 border-[#3B322C]/30 cursor-not-allowed"
                : "bg-[#E27D60] border-[#E27D60] hover:scale-105 active:scale-95"
            }`}
          >
            {/* Subtle rotating circle ring during mixing */}
            {mixing && (
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#E27D60] animate-spin"></div>
            )}

            <span className="text-base font-bold text-[#F9F6F0] tracking-wide">
              {mixing ? "Mixing..." : "MIX"}
            </span>
            <span className="text-[10px] text-[#F9F6F0]/80 mt-1">
              {mixing ? "Calculating..." : "Spin Outfit"}
            </span>
          </button>
        </div>

        <p id="mix-needs-weather" className="text-[11px] text-[#3B322C]/60 mt-4">
          {weather
            ? "Picks for today's weather, color harmony and your past feedback"
            : "Mix unlocks once we have today's weather"}
        </p>

        {/* Capsule Planner Link */}
        <div className="mt-8 pt-6 border-t border-[#3B322C]/10 w-full flex items-center justify-between bg-[#F9F6F0] p-4 rounded-xl border">
          <div className="text-left">
            <span className="text-xs font-semibold text-[#3B322C] block">Planning a Multi-Day Trip?</span>
            <span className="text-[11px] text-[#3B322C]/60 block">Synthesize an interchangeable travel capsule wardrobe.</span>
          </div>
          <Link
            href="/capsule"
            className="text-xs font-semibold px-3.5 py-1.5 bg-[#85A389]/15 text-[#85A389] hover:bg-[#85A389]/25 rounded-lg transition-colors shrink-0 ml-4"
          >
            Capsule Planner →
          </Link>
        </div>
      </div>
    </Layout>
  );
}

