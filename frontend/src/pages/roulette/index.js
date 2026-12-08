import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../../components/zine/ZineShell";
import WeatherTag from "../../components/zine/WeatherTag";
import { MixErrorNotice } from "../../components/zine/Notice";
import { useAuth } from "../../hooks/useAuth";
import { useWeather } from "../../hooks/useWeather";
import { outfitsApi } from "../../lib/api";
import { describeMixError } from "../../lib/outfitErrors";
import { issueDate } from "../../lib/zine";
import Icon from "../../components/zine/Icon";

// The occasion is stored with the outfit and shown on it; the engine scores
// on weather, color and taste (CLAUDE.md section 8).
const SCENES = [
  { id: "school", label: "School", sub: "lectures, labs, long walks" },
  { id: "casual", label: "Casual", sub: "just out and about" },
  { id: "date night", label: "Date night", sub: "dinner, a little effort" },
  { id: "smart casual", label: "Smart casual", sub: "reports, interviews" },
  { id: "gym", label: "Gym", sub: "move, sweat, repeat" },
];

function MixDesk() {
  const router = useRouter();
  const weatherState = useWeather();
  const { coords, savedCity } = weatherState;
  const [scene, setScene] = useState("casual");
  const [mixing, setMixing] = useState(false);
  const [error, setError] = useState(null);

  const mix = async () => {
    setError(null);
    setMixing(true);
    try {
      const location = !savedCity && coords ? { lat: coords.lat, lon: coords.lon } : {};
      const res = await outfitsApi.generateOutfit({ occasion: scene, ...location });
      router.push(`/roulette/result/${res.outfit.id}`);
    } catch (err) {
      setError(describeMixError(err));
      setMixing(false);
    }
  };

  return (
    <>
      <Dateline left="Plan" right={issueDate(new Date())} />
      <h1 className="zine-display text-[54px] mt-2">
        Pick the <span className="text-zine-tomato">occasion</span>
      </h1>
      <WeatherTag state={weatherState} prefix="fittr checked:" />

      <fieldset className="mt-4">
        <legend className="sr-only">Where are you going?</legend>
        <ul className="flex flex-col gap-2">
          {SCENES.map((s, i) => {
            const on = s.id === scene;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setScene(s.id)}
                  className={`w-full min-h-[64px] flex items-stretch text-left zine-rot ${
                    on ? "bg-zine-mustard border-2 border-zine-ink zine-shadow" : "border-b-[1.5px] border-dashed border-zine-ink"
                  }`}
                  style={{ "--r": on ? "-1.5deg" : "0deg" }}
                >
                  <span
                    className={`w-14 shrink-0 flex flex-col items-center justify-center text-[9px] font-bold leading-tight ${
                      on ? "border-r-2 border-dashed border-zine-ink" : "text-zine-ink-muted"
                    }`}
                  >
                    {on ? (
                      <>
                        ADMIT
                        <br />
                        ONE
                        <br />
                      </>
                    ) : null}
                    NO.0{i + 1}
                  </span>
                  <span className="px-3.5 flex flex-col justify-center">
                    <span className={`zine-display ${on ? "text-[28px]" : "text-[22px]"}`}>
                      {on && <span aria-hidden="true">✓ </span>}
                      {s.label}
                    </span>
                    <span className="zine-note text-[15px]">{s.sub}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <MixErrorNotice info={error} onRetry={mix} />

      <button
        type="button"
        onClick={mix}
        disabled={mixing || weatherState.loading}
        className="zine-btn zine-btn-primary w-full  mt-5 zine-btn-lg"
      >
        {mixing ? "Making it..." : "Make my outfit →"}
      </button>
      <p className="text-[11px] text-zine-ink-muted mt-2">
        {weatherState.loading
          ? "Waiting for the weather first. fittr never guesses it."
          : "Scored on today's weather, color harmony and what you kept or skipped."}
      </p>

      {/* The second thing Plan does: an ink button, so it's easy to find
          without competing with the tomato main button above. */}
      <div className="mt-8 pt-5 border-t-2 border-dashed border-zine-ink">
        <Link href="/capsule" className="zine-btn zine-btn-ink zine-btn-lg w-full">
          <Icon name="suitcase" size={24} />
          Trip packing planner →
        </Link>
        <p className="text-[11px] text-zine-ink-muted mt-2">
          Going away for a few days? fittr picks a small set of your clothes that mix and match for each day's weather.
        </p>
      </div>
    </>
  );
}

export default function RoulettePage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Plan" authWhat="outfit planning">
      {user && <MixDesk />}
    </ZineShell>
  );
}
