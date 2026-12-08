import React, { useEffect, useState } from "react";
import Link from "next/link";
import ZineShell, { Dateline } from "../../components/zine/ZineShell";
import Cutout from "../../components/zine/Cutout";
import { OutfitThumb } from "../../components/zine/OutfitStack";
import Notice from "../../components/zine/Notice";
import ReceiptLine from "../../components/capture/ReceiptLine";
import { useAuth } from "../../hooks/useAuth";
import { outfitsApi, weatherApi } from "../../lib/api";
import { displayName } from "../../lib/zine";

// What each day is for. The planner packs for every one and dresses each day
// for its own (backend app/services/occasion.py).
const DAY_KINDS = [
  { id: "casual", label: "Casual" },
  { id: "travel", label: "Transit" },
  { id: "work", label: "Work" },
  { id: "formal", label: "Formal" },
];
const KIND_LABEL = Object.fromEntries(DAY_KINDS.map((k) => [k.id, k.label]));
const MIN_DAYS = 2;
const MAX_DAYS = 14;

// Capsule payloads carry image_url; the shared pieces read processed_image_url.
const asPiece = (it) => ({ ...it, processed_image_url: it.image_url, color: it.color || it.primary_color });

function blankDay(day) {
  return { day, temperature: 20, condition: "Clear", is_raining: false, occasion: "casual" };
}

/**
 * Capsule planner (extra feature, not part of the core defense): a small
 * interchangeable packing list for a trip. The trip forecast is a planning
 * form the user fills in; day 1 starts from today's real weather if we have it.
 */
function Planner() {
  const [days, setDays] = useState(3);
  const [forecast, setForecast] = useState([1, 2, 3].map(blankDay));
  const [seeded, setSeeded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [capsule, setCapsule] = useState(null);
  const [packed, setPacked] = useState({});

  useEffect(() => {
    setForecast((prev) => Array.from({ length: days }, (_, i) => (prev[i] ? { ...prev[i], day: i + 1 } : blankDay(i + 1))));
  }, [days]);

  useEffect(() => {
    weatherApi
      .getWeather()
      .then((w) => {
        if (typeof w?.temperature !== "number") return;
        setForecast((prev) => {
          const next = [...prev];
          next[0] = { ...next[0], temperature: Math.round(w.temperature), condition: w.condition || "Clear", is_raining: Boolean(w.is_raining) };
          return next;
        });
        setSeeded(true);
      })
      .catch(() => {
        // No saved city or weather down: the trip days stay as plain inputs.
      });
  }, []);

  const updateDay = (i, field, value) =>
    setForecast((prev) => prev.map((d, j) => (j === i ? { ...d, [field]: value } : d)));

  const plan = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await outfitsApi.generateCapsule(days, "casual", forecast);
      setCapsule(res.capsule);
      setPacked({});
    } catch (err) {
      setError(err.message || "Couldn't plan the capsule. You may need more pieces in your closet.");
    } finally {
      setLoading(false);
    }
  };

  const manifest = capsule?.packing_manifest || [];
  const packedCount = manifest.filter((it) => packed[it.id]).length;
  const kinds = [...new Set((capsule?.schedule || []).map((d) => d.occasion).filter(Boolean))]
    .map((k) => (KIND_LABEL[k] || k).toLowerCase())
    .join(", ");

  return (
    <>
      <Dateline
        left={
          <Link href="/roulette" className="min-h-[44px] inline-flex items-center">
            ← Back
          </Link>
        }
        right="Trip packing"
      />
      <h1 className="zine-display text-[54px] mt-1">
        Pack the <span className="text-zine-tomato">bag</span>
      </h1>
      <p className="zine-note text-lg mt-1">a few pieces that all work together, for the whole trip.</p>

      <section className="mt-4 flex items-center justify-between border-2 border-zine-ink bg-zine-card p-2">
        <span className="text-[11px] font-bold uppercase pl-1" id="days-label">
          Trip length
        </span>
        <div className="flex items-center gap-2" role="group" aria-labelledby="days-label">
          <button type="button" aria-label="One day less" disabled={days <= MIN_DAYS} onClick={() => setDays(days - 1)} className="zine-btn zine-btn-paper w-11 px-0">
            −
          </button>
          <span className="zine-display text-3xl w-20 text-center" aria-live="polite">
            {days} days
          </span>
          <button type="button" aria-label="One day more" disabled={days >= MAX_DAYS} onClick={() => setDays(days + 1)} className="zine-btn zine-btn-paper w-11 px-0">
            +
          </button>
        </div>
      </section>

      <h2 className="text-[11px] font-bold uppercase mt-4">Each day: what it&apos;s for and the weather (°C)</h2>
      <p className="text-[11px] text-zine-ink-muted">
        {seeded ? "Day 1 starts from today's weather. Change any day." : "No live weather here, so set each day yourself."}
      </p>
      <ul className="grid grid-cols-3 gap-2 mt-2">
        {forecast.map((d, i) => (
          <li key={d.day} className="border-2 border-zine-ink bg-zine-paper-light p-1.5 text-[11px]">
            <span className="block font-bold">DAY {d.day}</span>
            <label className="sr-only" htmlFor={`kind-${d.day}`}>
              Day {d.day} is for
            </label>
            <select
              id={`kind-${d.day}`}
              value={d.occasion}
              onChange={(e) => updateDay(i, "occasion", e.target.value)}
              className="zine-input text-xs px-1.5 mt-1 font-bold uppercase"
            >
              {DAY_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor={`temp-${d.day}`}>
              Day {d.day} temperature in °C
            </label>
            <input
              id={`temp-${d.day}`}
              type="number"
              inputMode="numeric"
              value={d.temperature}
              onChange={(e) => updateDay(i, "temperature", Number.parseFloat(e.target.value) || 0)}
              className="zine-input text-xs px-1.5 mt-1"
            />
            <button
              type="button"
              aria-pressed={d.is_raining}
              onClick={() => updateDay(i, "is_raining", !d.is_raining)}
              className={`w-full min-h-[44px] mt-1 border-2 border-zine-ink font-bold uppercase ${d.is_raining ? "bg-zine-cobalt text-white" : ""}`}
            >
              {d.is_raining ? "☂ Rain" : "Dry"}
            </button>
          </li>
        ))}
      </ul>

      {error && <Notice title="No capsule yet">{error}</Notice>}

      <button type="button" onClick={plan} disabled={loading} className="zine-btn zine-btn-primary zine-btn-lg w-full mt-5">
        {loading ? "Packing..." : "Plan the capsule →"}
      </button>

      {capsule && (
        <>
          <section aria-label="Packing list" className="zine-receipt zine-rot mt-8 px-4 pt-4" style={{ "--r": "-0.6deg" }}>
            <p className="zine-display text-2xl text-center">packing list</p>
            <p className="text-[10px] text-center text-zine-ink-muted uppercase tracking-widest">
              {days} days · {kinds || "casual"} · {packedCount}/{manifest.length} packed
            </p>
            <div className="zine-dashed my-3" />
            <ul className="space-y-1">
              {manifest.map((it) => {
                const on = Boolean(packed[it.id]);
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPacked((p) => ({ ...p, [it.id]: !on }))}
                      className="w-full min-h-[48px] flex items-center gap-2 text-left text-xs"
                    >
                      <span className="w-6 h-6 shrink-0 border-2 border-zine-ink flex items-center justify-center font-bold">{on ? "✓" : ""}</span>
                      <span className="w-10 h-10 shrink-0 flex items-center justify-center">
                        <Cutout item={asPiece(it)} maxHeight={40} />
                      </span>
                      <span className={`flex-1 truncate ${on ? "line-through text-zine-ink-muted" : ""}`}>{displayName(asPiece(it))}</span>
                      <span className="text-[10px] uppercase text-zine-ink-muted">{it.category}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="zine-dashed my-3" />
            <ul className="space-y-1.5">
              <ReceiptLine label="Pieces" value={`${capsule.total_garments}`} />
              <ReceiptLine label="Tops / bottoms" value={`${capsule.metrics?.upperwear_count || 0} / ${capsule.metrics?.lowerwear_count || 0}`} />
              <ReceiptLine label="Mix-and-match" value={`${Math.round((capsule.metrics?.interchangeability_score || 0) * 100)}%`} />
              <ReceiptLine label="Different looks" value={`${capsule.metrics?.distinct_outfits_count ?? capsule.days}`} />
              <ReceiptLine label="Rain" value={capsule.metrics?.rain_prepared ? "covered" : "dry days only"} />
            </ul>
          </section>

          <h2 className="zine-display text-3xl mt-8">Day by day</h2>
          <ul className="mt-2">
            {(capsule.schedule || []).map((day) => (
              <li key={day.day} className="zine-row flex items-center gap-3 py-2.5">
                <OutfitThumb items={(day.items || []).map(asPiece)} />
                <span className="flex-1 min-w-0">
                  <span className="block zine-display text-[22px]">Day {day.day}</span>
                  <span className="block text-[10px] font-bold uppercase">
                    {day.occasion ? `${KIND_LABEL[day.occasion] || day.occasion} · ` : ""}
                    {day.weather?.temperature}°C · {day.weather?.condition}
                    {day.weather?.is_raining ? " · rain" : ""}
                  </span>
                  <span className="block zine-note text-[15px] truncate">
                    {(day.items || []).map((it) => displayName(asPiece(it))).join(", ")}
                  </span>
                </span>
                <span className="text-[11px] font-bold shrink-0">{Math.round((day.harmony_score || 0) * 100)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default function CapsulePlannerPage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Trip packing planner" authWhat="the trip packing planner">
      {user && <Planner />}
    </ZineShell>
  );
}
