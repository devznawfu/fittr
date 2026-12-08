import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell from "../components/zine/ZineShell";
import IssueCover from "../components/zine/IssueCover";
import WeatherTag from "../components/zine/WeatherTag";
import StartChecklist from "../components/zine/StartChecklist";
import Tour from "../components/zine/Tour";
import { MixErrorNotice } from "../components/zine/Notice";
import { useAuth } from "../hooks/useAuth";
import { useWeather } from "../hooks/useWeather";
import { itemsApi, outfitsApi } from "../lib/api";
import { describeMixError } from "../lib/outfitErrors";
import { play } from "../lib/sound";
import { usePrefs } from "../lib/prefs";
import { checklist } from "../lib/tutorial";
import { isSameLocalDay, issueDate, issueNumber } from "../lib/zine";
import { exactLocks, isCustomLine, lineIds } from "../lib/reels";

/**
 * TODAY: the daily issue (Phase 6). Today's latest fit is the cover look of a
 * zine issue, with the weather as a cover line and the score as a stamp. No
 * fit yet today -> a blank cover and one tap prints it. NEXT ISSUE asks the
 * engine again (the recent-outfit penalty makes it the next best) and turns
 * to it with the transition picked on YOU.
 */
function TodayBoard() {
  const router = useRouter();
  const weatherState = useWeather();
  const { coords, savedCity } = weatherState;

  const [outfit, setOutfit] = useState(null);
  const [edition, setEdition] = useState(0); // 0 = first issue today, 1 = "B", ...
  const [rack, setRack] = useState(null); // { pieces, toCheck }
  const [closet, setCloset] = useState(null); // every piece, for the reels
  const [history, setHistory] = useState(null); // past outfits, for the getting-started checklist
  const [locks, setLocks] = useState({}); // slot -> item kept through spins
  const [line, setLine] = useState(null); // the reels' pay line
  const [order, setOrder] = useState(null); // engine's reel order: slot -> ids, best first
  const [lineScore, setLineScore] = useState(null); // { key, score } for a line you built
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // "mix" | "wear"
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [hist, items] = await Promise.allSettled([outfitsApi.getHistory(), itemsApi.getItems()]);
      if (!alive) return;
      if (hist.status === "fulfilled") {
        const todays = (hist.value.history || []).filter((o) => isSameLocalDay(o.created_at));
        setOutfit(todays[0] || null);
        setHistory(hist.value.history || []);
        setEdition(Math.max(0, todays.length - 1));
      }
      if (items.status === "fulfilled") {
        const list = items.value.items || [];
        setRack({ pieces: list.length, toCheck: list.filter((i) => i.needs_review).length });
        setCloset(list);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // The server fetches the weather; send device coordinates only when there
  // is no saved city (same rule as the Mix page).
  const location = useCallback(
    () => (!savedCity && coords ? { lat: coords.lat, lon: coords.lon } : {}),
    [coords, savedCity]
  );

  const mix = useCallback(async () => {
    setBusy("mix");
    setError(null);
    try {
      // Locked reels go to the engine, which picks the rest around them.
      const locked = Object.keys(locks).length ? lineIds(locks) : undefined;
      const res = await outfitsApi.generateOutfit({ occasion: outfit?.occasion || "casual", ...location(), locked });
      if (outfit) setEdition((n) => n + 1);
      setLine(null); // the reels report the new pay line once they stop
      setOrder(res.reels || null);
      setOutfit(res.outfit);
      setHistory((h) => [res.outfit, ...(h || [])]); // ticks "Get today's outfit" right away
    } catch (err) {
      setError(describeMixError(err));
    } finally {
      setBusy(null);
    }
  }, [location, outfit, locks]);

  const wear = async () => {
    play("thud");
    if (custom) {
      // Your own mix: save exactly this line (every slot locked), then log it.
      setBusy("wear");
      try {
        const res = await outfitsApi.generateOutfit({
          occasion: outfit.occasion || "casual",
          ...location(),
          locked: exactLocks(line),
        });
        await outfitsApi.submitFeedback(res.outfit.id, "accepted");
        router.push(`/roulette/result/${res.outfit.id}`);
      } catch (err) {
        setBusy(null);
        setError({ title: "Couldn't save your outfit", text: err.message, retry: false });
      }
      return;
    }
    if (outfit.status !== "accepted" && outfit.status !== "worn") {
      setBusy("wear");
      try {
        await outfitsApi.submitFeedback(outfit.id, "accepted");
      } catch (err) {
        setBusy(null);
        setError({ title: "Couldn't log that", text: err.message, retry: false });
        return;
      }
    }
    router.push(`/roulette/result/${outfit.id}`);
  };

  const onLock = useCallback((slot, item) => {
    setLocks((l) => {
      const next = { ...l };
      if (next[slot]) delete next[slot];
      else if (item) next[slot] = item;
      return next;
    });
  }, []);
  const custom = Boolean(outfit && line && isCustomLine(line, outfit));
  const lineKey = custom ? JSON.stringify(lineIds(line)) : null;

  // A line you built gets its own score, live (read only on the server). A
  // short wait first, so a quick run of swipes asks once.
  useEffect(() => {
    if (!lineKey) return undefined;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await outfitsApi.scoreOutfit({ items: JSON.parse(lineKey), ...location() });
        if (alive) setLineScore({ key: lineKey, score: res.score });
      } catch {
        // No score: the seal keeps its "?".
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [lineKey, location]);

  const customScore = lineScore && lineScore.key === lineKey ? lineScore.score : null;
  const reels = closet ? { closet, order, locks, onLock, onLineChange: setLine, custom, customScore } : null;

  const logged = outfit && outfit.status !== "generated";
  const { startHidden } = usePrefs();
  const start = closet && history ? checklist({ items: closet, history }) : null;
  const needPieces = Boolean(start && !start.steps[0].done);
  const waitingForWeather = weatherState.loading;
  const now = new Date();

  return (
    <>
      <h1 className="sr-only">Today&apos;s fit</h1>
      {(!weatherState.weather || !outfit) && <WeatherTag state={weatherState} />}

      {loading ? (
        <p className="zine-note text-lg mt-8 text-zine-ink-muted">getting today&apos;s outfit...</p>
      ) : rack && rack.pieces === 0 ? (
        <div className="zine-cover mt-3 text-center">
          <p className="zine-cover-mast text-left">fittr</p>
          <p className="zine-display text-[34px] mt-8">Your closet is empty</p>
          <p className="text-xs mt-2 mb-6 max-w-[26ch] mx-auto">
            Add a few pieces first. fittr needs at least a top and a bottom to make an outfit.
          </p>
          <Link href="/wardrobe/upload" className="zine-btn zine-btn-primary">
            + Add a piece
          </Link>
        </div>
      ) : outfit ? (
        <IssueCover outfit={outfit} weather={weatherState.weather} edition={edition} reels={reels} />
      ) : (
        <div className="zine-cover mt-3">
          <div className="flex items-end justify-between border-b-2 border-zine-ink pb-1">
            <p className="zine-cover-mast">fittr</p>
            <p className="text-right text-[10px] font-bold leading-tight uppercase pb-1.5">
              No. {issueNumber(now)}
              <br />
              {issueDate(now)}
            </p>
          </div>
          <div className="zine-halftone opacity-20 h-56 mt-4" aria-hidden="true" />
          <p className="zine-note text-xl text-center -mt-36 relative">no outfit yet today</p>
          <p className="text-[11px] text-center mt-2 mb-24 relative max-w-[30ch] mx-auto">
            fittr reads the weather, your colors and what you kept, then picks an outfit for you.
          </p>
        </div>
      )}

      <MixErrorNotice info={error} onRetry={mix} />

      {!loading && rack?.pieces !== 0 && (
        <div className="flex gap-2.5 mt-4">
          {outfit ? (
            <>
              <button
                type="button"
                onClick={wear}
                data-sound="own"
                data-tour="wear"
                disabled={Boolean(busy)}
                className="zine-btn zine-btn-primary flex-1 zine-btn-lg"
              >
                {busy === "wear" ? "Logging..." : logged && !custom ? "See it →" : "Wear this →"}
              </button>
              <button
                type="button"
                onClick={mix}
                disabled={Boolean(busy) || waitingForWeather}
                className="zine-btn zine-btn-paper zine-btn-lg"
                data-tour="new"
              >
                {busy === "mix" ? "Changing..." : Object.keys(locks).length ? "Change the rest" : "New outfit"}
              </button>
            </>
          ) : needPieces ? (
            // No top or no bottom yet: an outfit can't be made, so the main
            // button adds a piece instead of failing (newcomer checklist).
            <Link href="/wardrobe/upload" className="zine-btn zine-btn-primary flex-1 zine-btn-lg">
              + Add a piece
            </Link>
          ) : (
            <button
              type="button"
              onClick={mix}
              disabled={Boolean(busy) || waitingForWeather}
              className="zine-btn zine-btn-primary flex-1 zine-btn-lg"
            >
              {busy === "mix" ? "Getting it..." : "Get today's outfit →"}
            </button>
          )}
        </div>
      )}

      {!loading && !startHidden && <StartChecklist list={start} />}
      {outfit && closet && <Tour ready={!busy} />}

      <div className="mt-6 border-t-2 border-dashed border-zine-ink text-xs font-bold uppercase">
        <Link href="/history" className="zine-row flex justify-between items-center min-h-[44px]">
          Past outfits <span aria-hidden="true">→</span>
        </Link>
        {rack && (
          <Link href={rack.toCheck ? "/wardrobe?needs_review=true" : "/wardrobe"} className="zine-row flex justify-between items-center min-h-[44px]">
            <span>
              {rack.pieces} piece{rack.pieces === 1 ? "" : "s"} in your closet
              {rack.toCheck > 0 && <span className="text-zine-tomato-text"> · {rack.toCheck} to check</span>}
            </span>
            <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
    </>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Today" authWhat="today's fit">
      {user && <TodayBoard />}
    </ZineShell>
  );
}
