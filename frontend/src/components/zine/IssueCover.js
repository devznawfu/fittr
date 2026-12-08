import React, { useEffect, useState } from "react";
import OutfitStack from "./OutfitStack";
import IssueReels from "./IssueReels";
import { Seal } from "./Stamps";
import { useMotion } from "../../lib/motion";
import { play } from "../../lib/sound";
import { useTemp } from "../../lib/prefs";
import { issueDate, issueLabel, issueNumber, scorePercent, statusStamp } from "../../lib/zine";

// How long each transition runs (ms), so the old cover is removed by a timer
// and never depends on an animationend event (reduced motion has none).
const FX_MS = { turn: 700, calm: 220, none: 0 };
// The seal lands just as the old page has turned away.
const STAMP_AT = FX_MS.turn - 140;
// With reels, the seal lands just after the last reel stops (reels.js stopTimes).
const REEL_STAMP_AT = 900;

/** The weather as a cover line, e.g. "27° & clear" / "no rain today". */
function coverWeather(weather, temp) {
  if (!weather) return null;
  return {
    big: `${temp(weather.temperature)} & ${String(weather.condition || "").toLowerCase()}`,
    small: weather.is_raining ? "rain out there: rain-safe pieces only" : "no rain on the forecast",
    stale: weather.is_stale,
  };
}

function Cover({ outfit, weather, edition, fx, stamp = false, reels = null }) {
  const temp = useTemp();
  const logged = outfit.status && outfit.status !== "generated";
  const score = scorePercent(outfit.score);
  const line = coverWeather(weather, temp);
  const day = new Date(outfit.created_at || Date.now());

  return (
    <article
      className={`zine-cover ${fx ? `fx-${fx}` : ""}`}
      aria-label={`Today's outfit: ${(outfit.items || []).length} pieces`}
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

      {reels ? (
        <IssueReels
          outfit={outfit}
          closet={reels.closet}
          order={reels.order}
          locks={reels.locks}
          onLock={reels.onLock}
          onLineChange={reels.onLineChange}
        />
      ) : (
        <OutfitStack items={outfit.items} className="mt-1" />
      )}

      <footer className="flex items-end justify-between mt-1">
        <span className="flex flex-col items-start gap-0.5" aria-hidden="true">
          <span className="zine-barcode w-[74px] h-[22px]" />
          <span className="text-[8px] font-bold tracking-[0.2em]">{String(issueNumber(day)).padStart(6, "0")}</span>
        </span>
        <span
          key={reels ? outfit.id : "seal"}
          className={stamp || reels ? "fx-stamp" : ""}
          style={stamp || reels ? { "--stamp-delay": `${reels ? REEL_STAMP_AT : STAMP_AT}ms` } : undefined}
        >
          {reels?.custom ? (
            <Seal big={scorePercent(reels.customScore) ?? "?"} caption="your outfit" size={76} />
          ) : (
            <Seal
              big={logged ? statusStamp(outfit.status).text : score ?? "—"}
              caption={logged ? "logged" : "match"}
              size={76}
            />
          )}
        </span>
      </footer>
    </article>
  );
}

/**
 * TODAY's signature moment (Phase 6): the day's outfit as the cover look of
 * a zine issue. When the outfit changes (Next issue), the old cover turns
 * away like a page to show the new one underneath, and the score seal stamps
 * down (team pick 2026-12-07, over a print run and a paste-up). Calm mode
 * uses a short fade instead; reduced motion, no animation.
 */
export default function IssueCover({ outfit, weather, edition = 0, reels = null }) {
  const { level } = useMotion();
  if (reels) {
    // Reels mode: the reels spin to the new issue, so no page turn, and the
    // cover is never remounted (that would reset the reels).
    return outfit ? (
      <div className="zine-cover-stage relative mt-3">
        <Cover outfit={outfit} weather={weather} edition={edition} reels={reels} />
      </div>
    ) : null;
  }
  return <PageTurnCover outfit={outfit} weather={weather} edition={edition} level={level} />;
}

function PageTurnCover({ outfit, weather, edition, level }) {
  // The transition is decided while rendering (not in an effect), so the new
  // issue's first paint already carries its animation: no one-frame flash.
  const [stage, setStage] = useState({ outfit, leaving: null, mode: null, run: 0 });
  if (outfit && stage.outfit && outfit.id !== stage.outfit.id) {
    const mode = level === "full" ? "turn" : level;
    setStage({ outfit, leaving: mode === "turn" ? stage.outfit : null, mode, run: stage.run + 1 });
  } else if (outfit !== stage.outfit && (!stage.outfit || outfit?.id === stage.outfit?.id)) {
    setStage((s) => ({ ...s, outfit })); // first outfit, or the same one updated
  }

  const { mode, run, leaving } = stage;
  useEffect(() => {
    if (!run || !mode) return undefined;
    const full = mode === "turn";
    if (full) play("flick");
    const stamp = full ? setTimeout(() => play("thud"), STAMP_AT) : null;
    const done = setTimeout(
      () => setStage((s) => (s.run === run ? { ...s, leaving: null, mode: null } : s)),
      full ? STAMP_AT + 300 : FX_MS[mode] || 0
    );
    return () => {
      clearTimeout(done);
      if (stamp) clearTimeout(stamp);
    };
  }, [run, mode]);

  if (!outfit) return null;
  return (
    <div className="zine-cover-stage relative mt-3">
      {leaving && (
        <div className="absolute inset-0 z-40 pointer-events-none" aria-hidden="true">
          <Cover outfit={leaving} weather={weather} edition={Math.max(0, edition - 1)} fx="turn-out" />
        </div>
      )}
      <div className="relative z-10">
        <Cover
          key={outfit.id}
          outfit={outfit}
          weather={weather}
          edition={edition}
          fx={mode === "calm" ? "calm-in" : ""}
          stamp={mode === "turn"}
        />
      </div>
    </div>
  );
}
