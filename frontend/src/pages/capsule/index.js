import React, { useState, useEffect } from "react";
import Layout from "../../components/Layout";
import { outfitsApi, weatherApi } from "../../lib/api";

const OCCASIONS = [
  { id: "casual", label: "Casual Trip" },
  { id: "travel", label: "Travel & Transit" },
  { id: "work", label: "Work & Conference" },
  { id: "formal", label: "Formal Event" },
];

export default function CapsulePlannerPage() {
  const [days, setDays] = useState(3);
  const [occasion, setOccasion] = useState("casual");
  const [forecast, setForecast] = useState([
    { day: 1, temperature: 22, condition: "Sunny", rain_probability: 0.0 },
    { day: 2, temperature: 20, condition: "Pleasant", rain_probability: 0.1 },
    { day: 3, temperature: 19, condition: "Partly Cloudy", rain_probability: 0.0 },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [capsule, setCapsule] = useState(null);
  const [packedItems, setPackedItems] = useState({});

  // Sync forecast length when days slider changes
  useEffect(() => {
    setForecast((prev) => {
      const updated = [];
      for (let d = 1; d <= days; d++) {
        if (prev[d - 1]) {
          updated.push({ ...prev[d - 1], day: d });
        } else {
          updated.push({
            day: d,
            temperature: 20,
            condition: "Pleasant",
            rain_probability: 0.0,
          });
        }
      }
      return updated;
    });
  }, [days]);

  // Try fetching current weather to seed day 1
  useEffect(() => {
    async function loadCurrentWeather() {
      try {
        const w = await weatherApi.getWeather();
        if (w?.temperature) {
          setForecast((prev) => {
            const next = [...prev];
            if (next[0]) {
              next[0] = {
                ...next[0],
                temperature: Math.round(w.temperature),
                condition: w.condition || "Clear",
                rain_probability: w.rain_probability || 0.0,
              };
            }
            return next;
          });
        }
      } catch (err) {
        // Silently use defaults
      }
    }
    loadCurrentWeather();
  }, []);

  const handleGenerateCapsule = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await outfitsApi.generateCapsule(days, occasion, forecast);
      setCapsule(res.capsule);
      // Initialize packed status
      const initialPacked = {};
      (res.capsule.packing_manifest || []).forEach((item) => {
        initialPacked[item.id] = false;
      });
      setPackedItems(initialPacked);
    } catch (err) {
      setError(err.message || "Failed to formulate capsule wardrobe. Check closet garment count.");
    } finally {
      setLoading(false);
    }
  };

  const togglePacked = (itemId) => {
    setPackedItems((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const updateForecastDay = (dayIndex, field, value) => {
    setForecast((prev) => {
      const next = [...prev];
      if (next[dayIndex]) {
        next[dayIndex] = { ...next[dayIndex], [field]: value };
      }
      return next;
    });
  };

  return (
    <Layout>
      <div className="space-y-8 pb-16">
        {/* Header */}
        <div className="border-b border-[#3B322C]/10 pb-6">
          <div className="flex items-center space-x-2 text-xs uppercase tracking-wider text-[#85A389] font-semibold">
            <span>Trip Intelligence</span>
            <span>·</span>
            <span>Minimalist Packing</span>
          </div>
          <h1 className="text-3xl font-semibold text-[#3B322C] mt-1 tracking-tight">
            Capsule Wardrobe Planner
          </h1>
          <p className="text-sm text-[#3B322C]/60 mt-1 max-w-2xl">
            Synthesize a bounded, interchangeable garment subset tailored to your trip duration and
            weather forecast. Every selected top pairs effortlessly with multiple bottoms.
          </p>
        </div>

        {/* Configuration Card */}
        <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Duration Slider */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm font-semibold text-[#3B322C]">
                  Itinerary Duration
                </label>
                <span className="text-xs font-semibold px-2.5 py-1 bg-[#E27D60]/10 text-[#E27D60] rounded-md">
                  {days} {days === 1 ? "Day" : "Days"}
                </span>
              </div>
              <input
                type="range"
                min="2"
                max="14"
                value={days}
                onChange={(e) => setDays(parseInt(e.target.value, 10))}
                className="w-full accent-[#E27D60] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-[#3B322C]/50 mt-1">
                <span>Weekend (2-3d)</span>
                <span>Week (7d)</span>
                <span>Fortnight (14d)</span>
              </div>
            </div>

            {/* Occasion Selector */}
            <div>
              <label className="text-sm font-semibold text-[#3B322C] block mb-2">
                Trip Style & Context
              </label>
              <div className="grid grid-cols-2 gap-2">
                {OCCASIONS.map((occ) => (
                  <button
                    key={occ.id}
                    type="button"
                    onClick={() => setOccasion(occ.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                      occasion === occ.id
                        ? "border-[#E27D60] bg-[#E27D60]/10 text-[#E27D60] font-semibold"
                        : "border-[#3B322C]/15 text-[#3B322C]/70 hover:border-[#3B322C]/30"
                    }`}
                  >
                    {occ.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Day-by-Day Forecast Preview & Adjustments */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs uppercase tracking-wider text-[#3B322C]/70 font-semibold">
                Daily Forecast Preview ({days} Days)
              </span>
              <span className="text-[11px] text-[#3B322C]/50">
                Adjust temperature or rain risks per day
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
              {forecast.map((fc, idx) => (
                <div
                  key={fc.day}
                  className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-lg p-2.5 flex flex-col space-y-2"
                >
                  <div className="flex items-center justify-between text-xs font-medium text-[#3B322C]">
                    <span>Day {fc.day}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        fc.rain_probability > 0.3
                          ? "bg-blue-100 text-blue-800"
                          : "bg-[#85A389]/15 text-[#85A389]"
                      }`}
                    >
                      {fc.temperature}°C
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-[#3B322C]/60 block">Temp (°C)</label>
                    <input
                      type="number"
                      value={fc.temperature}
                      onChange={(e) =>
                        updateForecastDay(idx, "temperature", parseFloat(e.target.value) || 20)
                      }
                      className="w-full text-xs px-2 py-1 bg-white border border-[#3B322C]/15 rounded text-[#3B322C]"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="text-[10px] text-[#3B322C]/60">Rain?</label>
                    <button
                      type="button"
                      onClick={() =>
                        updateForecastDay(
                          idx,
                          "rain_probability",
                          fc.rain_probability > 0.3 ? 0.0 : 0.8
                        )
                      }
                      className={`text-[10px] px-2 py-0.5 rounded transition-colors ${
                        fc.rain_probability > 0.3
                          ? "bg-blue-600 text-white font-semibold"
                          : "border border-[#3B322C]/15 text-[#3B322C]/60"
                      }`}
                    >
                      {fc.rain_probability > 0.3 ? "Rainy" : "Dry"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Trigger */}
          <div className="flex items-center justify-between pt-2 border-t border-[#3B322C]/10">
            {error && <span className="text-xs text-[#E27D60]">{error}</span>}
            {!error && (
              <span className="text-xs text-[#3B322C]/50">
                Optimized with harmonic pairing & climate safeguards
              </span>
            )}
            <button
              type="button"
              onClick={handleGenerateCapsule}
              disabled={loading}
              className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#F9F6F0] bg-[#E27D60] rounded-lg hover:bg-[#E27D60]/90 transition-colors disabled:opacity-50"
            >
              {loading ? "Formulating Capsule..." : "Generate Capsule"}
            </button>
          </div>
        </div>

        {/* Capsule Results */}
        {capsule && (
          <div className="space-y-8 animate-fadeIn">
            {/* Metrics Ribbon */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-4">
                <span className="text-[11px] uppercase tracking-wider text-[#3B322C]/60 font-semibold block">
                  Total Garments
                </span>
                <span className="text-2xl font-bold text-[#3B322C] mt-1 block">
                  {capsule.total_garments} Pieces
                </span>
                <span className="text-[11px] text-[#3B322C]/50 mt-0.5 block">
                  {capsule.metrics?.upperwear_count || 0} tops · {capsule.metrics?.lowerwear_count || 0} bottoms
                </span>
              </div>

              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-4">
                <span className="text-[11px] uppercase tracking-wider text-[#3B322C]/60 font-semibold block">
                  Interchangeability
                </span>
                <span className="text-2xl font-bold text-[#85A389] mt-1 block">
                  {Math.round((capsule.metrics?.interchangeability_score || 0.8) * 100)}%
                </span>
                <span className="text-[11px] text-[#3B322C]/50 mt-0.5 block">
                  Mutual color & style harmony
                </span>
              </div>

              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-4">
                <span className="text-[11px] uppercase tracking-wider text-[#3B322C]/60 font-semibold block">
                  Distinct Outfits
                </span>
                <span className="text-2xl font-bold text-[#E27D60] mt-1 block">
                  {capsule.metrics?.distinct_outfits_count || capsule.days} Looks
                </span>
                <span className="text-[11px] text-[#3B322C]/50 mt-0.5 block">
                  No identical looks repeated
                </span>
              </div>

              <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-4">
                <span className="text-[11px] uppercase tracking-wider text-[#3B322C]/60 font-semibold block">
                  Climate Readiness
                </span>
                <div className="flex items-center space-x-2 mt-2">
                  <span
                    className={`text-xs px-2 py-0.5 rounded font-medium ${
                      capsule.metrics?.rain_prepared
                        ? "bg-[#85A389]/15 text-[#85A389]"
                        : "bg-[#E27D60]/10 text-[#E27D60]"
                    }`}
                  >
                    {capsule.metrics?.rain_prepared ? "✓ Rain Ready" : "Dry Only"}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded font-medium bg-[#85A389]/15 text-[#85A389]">
                    ✓ Layered
                  </span>
                </div>
              </div>
            </div>

            {/* Flatlay Packing Manifest Checklist */}
            <div className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#3B322C]/10 pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#3B322C]">
                    Packing Manifest Flatlay Checklist
                  </h2>
                  <p className="text-xs text-[#3B322C]/60">
                    Tick items as you place them into your luggage.
                  </p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-[#85A389]/10 text-[#85A389] rounded-md">
                  {Object.values(packedItems).filter(Boolean).length} / {capsule.packing_manifest?.length || 0} Packed
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {(capsule.packing_manifest || []).map((item) => {
                  const isPacked = packedItems[item.id];
                  return (
                    <div
                      key={item.id}
                      onClick={() => togglePacked(item.id)}
                      className={`cursor-pointer border rounded-lg p-3 transition-colors flex items-center justify-between ${
                        isPacked
                          ? "bg-[#85A389]/10 border-[#85A389]/40 opacity-75"
                          : "bg-white border-[#3B322C]/10 hover:border-[#E27D60]/50"
                      }`}
                    >
                      <div className="flex items-center space-x-3 overflow-hidden">
                        <div className="w-10 h-10 rounded-md bg-[#F9F6F0] border border-[#3B322C]/10 flex items-center justify-center overflow-hidden shrink-0">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-semibold uppercase text-[#3B322C]/40">
                              {(item.category || "item").slice(0, 2)}
                            </span>
                          )}
                        </div>
                        <div className="truncate">
                          <p
                            className={`text-xs font-medium truncate ${
                              isPacked ? "line-through text-[#3B322C]/50" : "text-[#3B322C]"
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="text-[10px] text-[#3B322C]/60 capitalize truncate">
                            {item.category} · {item.primary_color || "Neutral"}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 ml-2">
                        <div
                          className={`w-5 h-5 rounded border flex items-center justify-center text-xs font-bold transition-colors ${
                            isPacked
                              ? "bg-[#85A389] border-[#85A389] text-white"
                              : "border-[#3B322C]/30 bg-transparent text-transparent"
                          }`}
                        >
                          ✓
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Day-by-Day Outfit Schedule */}
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-[#3B322C]">
                  Day-by-Day Outfit Schedule
                </h2>
                <p className="text-xs text-[#3B322C]/60">
                  Pre-planned daily combinations harmonized against weather and temperature conditions.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(capsule.schedule || []).map((day) => (
                  <div
                    key={day.day}
                    className="bg-[#F9F6F0] border border-[#3B322C]/10 rounded-xl p-4 flex flex-col justify-between space-y-3"
                  >
                    {/* Day Weather Header */}
                    <div className="flex items-center justify-between border-b border-[#3B322C]/10 pb-2.5">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-[#E27D60]">
                          Day {day.day}
                        </span>
                        <span className="text-[11px] text-[#3B322C]/50">
                          {day.weather?.condition || "Pleasant"}
                        </span>
                      </div>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#85A389]/15 text-[#85A389]">
                        {day.weather?.temperature}°C
                      </span>
                    </div>

                    {/* Outfit Garment Thumbnails */}
                    <div className="grid grid-cols-2 gap-2">
                      {(day.items || []).map((it) => (
                        <div
                          key={it.id}
                          className="bg-white border border-[#3B322C]/10 rounded-lg p-2 flex items-center space-x-2"
                        >
                          <div className="w-8 h-8 rounded bg-[#F9F6F0] flex items-center justify-center shrink-0 overflow-hidden">
                            {it.image_url ? (
                              <img
                                src={it.image_url}
                                alt={it.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[9px] font-semibold text-[#3B322C]/40 uppercase">
                                {(it.category || "").slice(0, 2)}
                              </span>
                            )}
                          </div>
                          <div className="truncate">
                            <p className="text-[11px] font-medium text-[#3B322C] truncate">
                              {it.name}
                            </p>
                            <p className="text-[9px] text-[#3B322C]/50 capitalize truncate">
                              {it.category}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Style & Harmony Notes */}
                    <div className="pt-2 border-t border-[#3B322C]/10 flex items-center justify-between text-[11px]">
                      <span className="text-[#3B322C]/70 truncate max-w-[200px]">
                        {day.style_notes}
                      </span>
                      <span className="text-[#85A389] font-medium shrink-0">
                        {Math.round((day.harmony_score || 0.85) * 100)}% match
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

