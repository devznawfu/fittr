import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../components/zine/ZineShell";
import OutfitStack from "../components/zine/OutfitStack";
import WeatherTag from "../components/zine/WeatherTag";
import { Seal } from "../components/zine/Stamps";
import { MixErrorNotice } from "../components/zine/Notice";
import { useAuth } from "../hooks/useAuth";
import { useWeather } from "../hooks/useWeather";
import { itemsApi, outfitsApi } from "../lib/api";
import { describeMixError } from "../lib/outfitErrors";
import { isSameLocalDay, issueDate, issueNumber, scorePercent, statusStamp } from "../lib/zine";

/**
 * TODAY (Thrift Zine screen "Today"): today's latest fit as a head-to-toe
 * board with its score stamp. No fit yet today -> one tap mixes it. SHUFFLE
 * asks the engine again (the recent-outfit penalty makes it the next best).
 */
function TodayBoard() {
  const router = useRouter();
  const weatherState = useWeather();
  const { coords, savedCity } = weatherState;

  const [outfit, setOutfit] = useState(null);
  const [rack, setRack] = useState(null); // { pieces, toCheck }
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // "mix" | "wear"
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [hist, items] = await Promise.allSettled([outfitsApi.getHistory(), itemsApi.getItems()]);
      if (!alive) return;
      if (hist.status === "fulfilled") {
        const today = (hist.value.history || []).find((o) => isSameLocalDay(o.created_at));
        setOutfit(today || null);
      }
      if (items.status === "fulfilled") {
        const list = items.value.items || [];
        setRack({ pieces: list.length, toCheck: list.filter((i) => i.needs_review).length });
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const mix = useCallback(async () => {
    setBusy("mix");
    setError(null);
    try {
      // The server fetches the weather; send device coordinates only when
      // there is no saved city (same rule as the Mix page).
      const location = !savedCity && coords ? { lat: coords.lat, lon: coords.lon } : {};
      const res = await outfitsApi.generateOutfit({ occasion: outfit?.occasion || "casual", ...location });
      setOutfit(res.outfit);
    } catch (err) {
      setError(describeMixError(err));
    } finally {
      setBusy(null);
    }
  }, [coords, savedCity, outfit]);

  const wear = async () => {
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

  const score = scorePercent(outfit?.score);
  const logged = outfit && outfit.status !== "generated";
  const waitingForWeather = weatherState.loading;

  return (
    <>
      <Dateline left={`fittr zine — no. ${issueNumber()}`} right={issueDate(new Date())} />
      <div className="relative mt-1">
        <h1 className="zine-display text-[60px] pr-20">
          Today&apos;s <span className="text-zine-tomato">fit</span>
        </h1>
        {outfit && (
          <Seal
            className="absolute right-0 -top-1"
            big={logged ? statusStamp(outfit.status).text : score ?? "—"}
            caption={logged ? "logged" : "match"}
          />
        )}
      </div>

      <WeatherTag state={weatherState} />

      {loading ? (
        <p className="zine-note text-lg mt-8 text-zine-ink-muted">pulling today&apos;s page...</p>
      ) : rack && rack.pieces === 0 ? (
        <div className="zine-panel mt-4 p-6 text-center space-y-3">
          <p className="zine-display text-3xl">Your rack is empty</p>
          <p className="text-xs">Snap a few pieces first. fittr needs at least a top and a bottom.</p>
          <Link href="/wardrobe/upload" className="zine-btn zine-btn-primary">
            + Snap a piece
          </Link>
        </div>
      ) : outfit ? (
        <OutfitStack items={outfit.items} />
      ) : (
        <div className="zine-panel mt-4 px-6 py-10 text-center">
          <p className="zine-note text-xl">nothing on the board yet today</p>
          <p className="text-xs mt-2 text-zine-ink-muted">fittr checks the weather, your colors and your taste.</p>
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
                disabled={Boolean(busy)}
                className="zine-btn zine-btn-primary flex-1 zine-btn-lg"
              >
                {busy === "wear" ? "Logging..." : logged ? "Open it →" : "Wear it →"}
              </button>
              <button
                type="button"
                onClick={mix}
                disabled={Boolean(busy) || waitingForWeather}
                className="zine-btn zine-btn-paper zine-btn-lg"
              >
                {busy === "mix" ? "Mixing..." : "Shuffle"}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={mix}
              disabled={Boolean(busy) || waitingForWeather}
              className="zine-btn zine-btn-primary flex-1 zine-btn-lg"
            >
              {busy === "mix" ? "Mixing..." : "Mix today's fit →"}
            </button>
          )}
        </div>
      )}

      <div className="mt-6 border-t-2 border-dashed border-zine-ink text-xs font-bold uppercase">
        <Link href="/history" className="zine-row flex justify-between items-center min-h-[44px]">
          Back issues <span aria-hidden="true">→</span>
        </Link>
        {rack && (
          <Link href={rack.toCheck ? "/wardrobe?needs_review=true" : "/wardrobe"} className="zine-row flex justify-between items-center min-h-[44px]">
            <span>
              {rack.pieces} piece{rack.pieces === 1 ? "" : "s"} on the rack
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
