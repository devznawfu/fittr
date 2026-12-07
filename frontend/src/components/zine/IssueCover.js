import React, { useEffect, useState } from "react";
import OutfitStack from "./OutfitStack";
import { Seal } from "./Stamps";
import { useMotion } from "../../lib/motion";
import { play } from "../../lib/sound";
import { useTemp } from "../../lib/prefs";
import { issueDate, issueLabel, issueNumber, scorePercent, statusStamp } from "../../lib/zine";

// How long each Shuffle transition runs (ms), so the old cover is removed by
// a timer and never depends on an animationend event (reduced motion has none).
const FX_MS = { turn: 700, print: 900, paste: 0, calm: 220, none: 0 };

/** When the seal lands (ms after the new issue appears), for CSS and sound. */
function stampDelay(mode, pieces) {
  if (mode === "paste") return 140 * pieces + 300;
  return Math.max(0, (FX_MS[mode] || 0) - 140);
}

/** The weather as a cover line, e.g. "27° & clear" / "no rain today". */
function coverWeather(weather, temp) {
  if (!weather) return null;
  return {
    big: `${temp(weather.temperature)} & ${String(weather.condition || "").toLowerCase()}`,
    small: weather.is_raining ? "rain out there: rain-safe pieces only" : "no rain on the forecast",
    stale: weather.is_stale,
  };
}

function Cover({ outfit, weather, edition, fx, stampAt = null }) {
  const temp = useTemp();
  const logged = outfit.status && outfit.status !== "generated";
  const score = scorePercent(outfit.score);
  const line = coverWeather(weather, temp);
  const day = new Date(outfit.created_at || Date.now());

  return (
    <article
      className={`zine-cover ${fx ? `fx-${fx}` : ""}`}
      aria-label={`Today's issue: ${(outfit.items || []).length} pieces`}
    >
      <header className="flex items-end justify-between gap-2 border-b-2 border-zine-ink pb-1">
        <p className="zine-cover-mast" aria-label="fittr">
          fittr
        </p>
        <p className="text-right text-[10px] font-bold leading-tight uppercase pb-1.5">
          {issueLabel(day, edition)}
          <br />
          {issueDate(day)}
          <br />
          {outfit.occasion || "everyday"} edition
        </p>
      </header>

      {line && (
        <div className="mt-2 relative z-30 max-w-[62%]">
          <p className="zine-display text-[30px] leading-[0.9]">{line.big}</p>
          <p className="zine-note text-[15px] leading-tight mt-0.5">
            {line.stale ? "last known reading, provider offline" : line.small}
          </p>
        </div>
      )}

      <OutfitStack items={outfit.items} className="mt-1" />

      <footer className="flex items-end justify-between mt-1">
        <span className="flex flex-col items-start gap-0.5" aria-hidden="true">
          <span className="zine-barcode w-[74px] h-[22px]" />
          <span className="text-[8px] font-bold tracking-[0.2em]">{String(issueNumber(day)).padStart(6, "0")}</span>
        </span>
        <span
          className={stampAt === null ? "" : "fx-stamp"}
          style={stampAt === null ? undefined : { "--stamp-delay": `${stampAt}ms` }}
        >
          <Seal
            big={logged ? statusStamp(outfit.status).text : score ?? "—"}
            caption={logged ? "logged" : "match"}
            size={76}
          />
        </span>
      </footer>
    </article>
  );
}

/**
 * TODAY's signature moment (Phase 6): the day's outfit as the cover look of
 * a zine issue. When the outfit changes (Shuffle), the new issue arrives with
 * the transition picked on YOU: "turn" (the old cover turns away like a page),
 * "print" (the new cover feeds out of a copier under a light bar) or "paste"
 * (the pieces are pasted onto the cover one by one). Calm mode and reduced
 * motion replace all three with a short fade.
 */
export default function IssueCover({ outfit, weather, edition = 0 }) {
  const { level, fx } = useMotion();
  // The transition is decided while rendering (not in an effect), so the new
  // issue's first paint already carries its animation: no one-frame flash.
  const [stage, setStage] = useState({ outfit, leaving: null, mode: null, run: 0 });
  if (outfit && stage.outfit && outfit.id !== stage.outfit.id) {
    const mode = level === "full" ? fx : level;
    setStage({
      outfit,
      leaving: mode === "turn" || mode === "print" ? stage.outfit : null,
      mode,
      run: stage.run + 1,
    });
  } else if (outfit !== stage.outfit && (!stage.outfit || outfit?.id === stage.outfit?.id)) {
    setStage((s) => ({ ...s, outfit })); // first outfit, or the same one updated
  }

  const { mode, run, leaving } = stage;
  const pieces = (outfit?.items || []).length;
  useEffect(() => {
    if (!run || !mode) return undefined;
    if (mode === "turn") play("flick");
    if (mode === "print") play("print", 8);
    const stampAt = stampDelay(mode, pieces);
    const stamp = level === "full" ? setTimeout(() => play("thud"), stampAt) : null;
    const done = setTimeout(
      () => setStage((s) => (s.run === run ? { ...s, leaving: null, mode: null } : s)),
      Math.max(FX_MS[mode] || 0, stampAt + 300)
    );
    return () => {
      clearTimeout(done);
      if (stamp) clearTimeout(stamp);
    };
    // Runs once per transition; level and piece count are read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  if (!outfit) return null;
  const behind = leaving && mode === "print"; // the copier feeds over the old page
  return (
    <div className="zine-cover-stage relative mt-3">
      {leaving && (
        <div className={`absolute inset-0 pointer-events-none ${behind ? "z-0" : "z-40"}`} aria-hidden="true">
          <Cover outfit={leaving} weather={weather} edition={Math.max(0, edition - 1)} fx={behind ? "" : "turn-out"} />
        </div>
      )}
      <div className="relative z-10">
        <Cover
          key={outfit.id}
          outfit={outfit}
          weather={weather}
          edition={edition}
          fx={mode ? `${mode}-in` : ""}
          stampAt={mode && level === "full" ? stampDelay(mode, pieces) : null}
        />
      </div>
    </div>
  );
}
