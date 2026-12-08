import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell from "../../../components/zine/ZineShell";
import OutfitStack from "../../../components/zine/OutfitStack";
import Notice from "../../../components/zine/Notice";
import { ScoreReceipt, Seal } from "../../../components/zine/Stamps";
import { useAuth } from "../../../hooks/useAuth";
import { outfitsApi } from "../../../lib/api";
import { useTemp } from "../../../lib/prefs";
import { useMotion } from "../../../lib/motion";
import { play } from "../../../lib/sound";
import { scorePercent, statusStamp } from "../../../lib/zine";

const AFTER = {
  accepted: "Kept. Your taste profile updates in the background for the next mix.",
  worn: "Logged as worn. Wear counts went up, and your taste profile updates in the background.",
  rejected: "Skipped. fittr will steer away from putting these pieces together again.",
};

function Heart({ filled }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" stroke="#1C1A17" strokeWidth="2" aria-hidden="true" fill={filled ? "#C23A24" : "none"}>
      <path d="M12 20s-7-4.4-9-8.6C1.5 8 3.5 5 6.8 5c2 0 3.4 1.2 5.2 3.2C13.8 6.2 15.2 5 17.2 5c3.3 0 5.3 3 3.8 6.4C19 15.6 12 20 12 20z" />
    </svg>
  );
}

function ResultBoard({ id }) {
  const temp = useTemp();
  const { level } = useMotion();
  const [outfit, setOutfit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    let alive = true;
    outfitsApi
      .getOutfit(id)
      .then((data) => {
        if (!alive) return;
        setOutfit(data.outfit);
        play("print", 9); // the receipt prints out (silent unless Sounds is on)
      })
      .catch((err) => alive && setLoadError(err.status === 404 ? "This fit isn't in your closet." : err.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  const feedback = async (status) => {
    play("thud");
    setBusy(status);
    setActionError("");
    try {
      await outfitsApi.submitFeedback(id, status);
      setOutfit((prev) => ({ ...prev, status }));
    } catch (err) {
      setActionError(err.message || "Couldn't save that. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const toggleFavorite = async () => {
    const next = !outfit.is_favorite;
    setActionError("");
    try {
      await outfitsApi.toggleFavorite(id, next);
      setOutfit((prev) => ({ ...prev, is_favorite: next }));
    } catch (err) {
      setActionError(err.message || "Couldn't update favorites.");
    }
  };

  if (loading) return <p className="zine-note text-lg text-zine-ink-muted">finding that page...</p>;
  if (loadError || !outfit) {
    return (
      <Notice title="Fit not found" action={<Link href="/roulette" className="zine-btn zine-btn-paper">Back</Link>}>
        {loadError || "This outfit doesn't exist."}
      </Notice>
    );
  }

  const w = outfit.weather_context || {};
  const meta = [outfit.occasion, typeof w.temperature === "number" ? temp(w.temperature) : null, w.condition]
    .filter(Boolean)
    .join(" · ");
  const words = (outfit.name || "Your fit").split(" ");
  const last = words.pop();
  const logged = outfit.status && outfit.status !== "generated";

  // Keyed on the status, so a new answer stamps down again (full motion only).
  const seal = (
    <span
      key={outfit.status || "generated"}
      className={`absolute right-0 top-0 ${level === "full" ? "fx-stamp" : ""}`}
      style={{ "--stamp-delay": logged ? "0ms" : "560ms" }}
    >
      {logged ? (
        <Seal big={statusStamp(outfit.status).text} caption="logged" />
      ) : (
        <Seal big={scorePercent(outfit.score) ?? "—"} caption="match" />
      )}
    </span>
  );

  return (
    <>
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase">
        <Link href="/dashboard" className="min-h-[44px] inline-flex items-center">
          ← Today
        </Link>
        <span className="truncate">{meta}</span>
        <button
          type="button"
          onClick={toggleFavorite}
          aria-pressed={Boolean(outfit.is_favorite)}
          aria-label={outfit.is_favorite ? "Remove from favorites" : "Save to favorites"}
          className={`w-11 h-11 shrink-0 border-2 border-zine-ink flex items-center justify-center ${outfit.is_favorite ? "bg-zine-mustard" : ""}`}
        >
          <Heart filled={outfit.is_favorite} />
        </button>
      </div>

      <div className="relative mt-1 min-h-[84px]">
        <h1 className="zine-display text-[44px] pr-24">
          {words.join(" ")} <span className="text-zine-tomato">{last}</span>
        </h1>
        {seal}
      </div>

      <OutfitStack items={outfit.items} />
      <ScoreReceipt score={outfit.score} metrics={outfit.metrics} printing={level === "full"} />

      <div aria-live="polite">
        {logged && AFTER[outfit.status] && <Notice tone="info">{AFTER[outfit.status]}</Notice>}
        {actionError && <Notice title="That didn't save">{actionError}</Notice>}
      </div>

      <div className="flex gap-2.5 mt-6">
        <button
          type="button"
          onClick={() => feedback("rejected")}
          data-sound="own"
          disabled={Boolean(busy)}
          aria-pressed={outfit.status === "rejected"}
          aria-label="Not for me"
          className="zine-btn zine-btn-paper w-[52px] h-[52px] px-0 shrink-0"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1C1A17" strokeWidth="2.6" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => feedback("worn")}
          data-sound="own"
          disabled={Boolean(busy)}
          aria-pressed={outfit.status === "worn"}
          className="zine-btn zine-btn-paper zine-btn-lg"
        >
          {busy === "worn" ? "..." : "Wore it"}
        </button>
        <button
          type="button"
          onClick={() => feedback("accepted")}
          data-sound="own"
          disabled={Boolean(busy)}
          aria-pressed={outfit.status === "accepted"}
          className="zine-btn zine-btn-primary flex-1 zine-btn-lg"
        >
          {busy === "accepted" ? "..." : "Wear this outfit →"}
        </button>
      </div>

      <Link
        href="/roulette"
        className="mt-6 flex justify-between items-center min-h-[44px] border-t-2 border-b-2 border-dashed border-zine-ink text-xs font-bold uppercase"
      >
        Make another outfit <span aria-hidden="true">→</span>
      </Link>
    </>
  );
}

export default function RouletteResultPage() {
  const { user } = useAuth();
  const { query, isReady } = useRouter();
  return (
    <ZineShell title="Your fit" authWhat="this outfit">
      {user && isReady && query.id && <ResultBoard id={String(query.id)} />}
    </ZineShell>
  );
}
