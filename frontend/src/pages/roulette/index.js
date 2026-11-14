import React, { useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../../components/Layout";
import WeatherChip from "../../components/WeatherChip";
import { useWeather } from "../../hooks/useWeather";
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
  const { weather } = useWeather();

  const [occasion, setOccasion] = useState("casual");
  const [preferredColor, setPreferredColor] = useState("");
  const [mixing, setMixing] = useState(false);
  const [error, setError] = useState("");

  const handleMix = async () => {
    setError("");
    setMixing(true);

    try {
      const weatherContext = weather
        ? {
            temperature: weather.temperature,
            condition: weather.condition,
            rain_probability: weather.rain_probability || 0,
            wind_speed: weather.wind_speed_kmh || 5,
          }
        : {
            temperature: 21,
            condition: "Pleasant",
            rain_probability: 0,
            wind_speed: 5,
          };

      const res = await outfitsApi.generateOutfit(
        weatherContext,
        occasion,
        preferredColor || null
      );

      if (res.outfit?.id) {
        router.push(`/roulette/result/${res.outfit.id}`);
      } else {
        throw new Error("Outfit generator did not return an outfit ID.");
      }
    } catch (err) {
      setError(
        err.message ||
          "Failed to synthesize outfit. Make sure you have at least one top and one bottom in your wardrobe!"
      );
      setMixing(false);
    }
  };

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
          <WeatherChip />
        </div>

        {error && (
          <div className="w-full mb-6 p-4 rounded-xl bg-[#E27D60]/10 border border-[#E27D60]/30 text-xs text-[#E27D60] text-center">
            <p className="font-semibold">{error}</p>
            <div className="mt-2">
              <Link href="/wardrobe/upload" className="underline font-medium">
                Add garments to your closet &rarr;
              </Link>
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
            disabled={mixing}
            onClick={handleMix}
            className={`relative group w-36 h-36 rounded-full flex flex-col items-center justify-center transition-all duration-300 border-2 ${
              mixing
                ? "bg-[#E27D60]/20 border-[#E27D60] cursor-wait"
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

        <p className="text-[11px] text-[#3B322C]/40 mt-4">
          OpenFashionCLIP vector matching + Weather adaptation active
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

