import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell, { Dateline } from "../components/zine/ZineShell";
import { OutfitThumb } from "../components/zine/OutfitStack";
import { StatusStamp } from "../components/zine/Stamps";
import Notice from "../components/zine/Notice";
import { useAuth } from "../hooks/useAuth";
import { outfitsApi } from "../lib/api";
import { useTemp } from "../lib/prefs";
import { groupByDay, issueDate, issueLabel, issueTime, outfitNames, outfitTitle } from "../lib/zine";

/**
 * Inline rename for one row of Past outfits: a text box (up to 60 characters)
 * with Save and Cancel. Empty goes back to describing the outfit by its pieces.
 */
function RenameForm({ outfit, onSaved, onCancel }) {
  const [draft, setDraft] = useState(outfit.custom_name || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputId = `rename-${outfit.id}`;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await outfitsApi.renameOutfit(outfit.id, draft.trim() || null);
      onSaved(data.outfit);
    } catch (err) {
      setError(err.message || "Couldn't rename it. Try again.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} onKeyDown={(e) => e.key === "Escape" && onCancel()} className="flex items-center gap-3 py-2">
      <OutfitThumb items={outfit.items} />
      <span className="flex-1 min-w-0">
        <label htmlFor={inputId} className="block text-[11px] font-bold uppercase">
          Name this outfit
        </label>
        <input
          id={inputId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={60}
          autoFocus
          placeholder={outfitNames(outfit.items) || "e.g. Rainy Monday"}
          className="zine-input text-xs mt-1"
        />
        <span className="flex items-center gap-1.5 mt-1.5">
          <button type="submit" disabled={busy} className="zine-btn zine-btn-ink px-3">
            Save
          </button>
          <button type="button" onClick={onCancel} className="zine-btn zine-btn-paper px-3">
            Cancel
          </button>
          <span className="text-[10px] text-zine-ink-muted leading-tight">Leave it empty to show the pieces.</span>
        </span>
        {error && (
          <span role="alert" className="block text-xs text-zine-tomato-text font-bold mt-1">
            {error}
          </span>
        )}
      </span>
    </form>
  );
}

/**
 * BACK ISSUES: the last 50 fits (status stamp per row) and the favorites, as
 * two folder tabs. /favorites lands on the second tab.
 */
function BackIssues() {
  const router = useRouter();
  const temp = useTemp();
  const tab = router.query.tab === "favorites" ? "favorites" : "history";
  const [history, setHistory] = useState(null);
  const [favorites, setFavorites] = useState(null);
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState(null); // outfit id with the text box open

  useEffect(() => {
    Promise.all([outfitsApi.getHistory(), outfitsApi.getFavorites()])
      .then(([h, f]) => {
        setHistory(h.history || []);
        setFavorites(f.favorites || []);
      })
      .catch((err) => setError(err.message || "Couldn't load your past outfits."));
  }, []);

  const showTab = (next) => router.replace({ pathname: "/history", query: next === "favorites" ? { tab: next } : {} }, undefined, { shallow: true });

  const unfavorite = async (id) => {
    setError("");
    try {
      await outfitsApi.toggleFavorite(id, false);
      setFavorites((prev) => prev.filter((o) => o.id !== id));
    } catch (err) {
      setError(err.message || "Couldn't update favorites.");
    }
  };

  // A renamed outfit comes back from the API: swap it into both lists.
  const renamed = (outfit) => {
    const swap = (list) => list && list.map((o) => (o.id === outfit.id ? { ...o, custom_name: outfit.custom_name } : o));
    setHistory(swap);
    setFavorites(swap);
    setRenaming(null);
  };

  const meta = (o) => {
    const w = o.weather_context || {};
    return [o.occasion, typeof w.temperature === "number" ? temp(w.temperature) : null, w.is_raining ? "rain" : null]
      .filter(Boolean)
      .join(" · ")
      .toUpperCase();
  };

  return (
    <>
      <Dateline
        left={
          <Link href="/dashboard" className="min-h-[44px] inline-flex items-center">
            ← Today
          </Link>
        }
        right="Last 50 fits"
      />
      <h1 className="zine-display text-[54px] mt-1">
        Back <span className="text-zine-tomato">issues</span>
      </h1>

      <div className="zine-tabs mt-3" role="group" aria-label="Show">
        <button type="button" className="zine-tab" aria-pressed={tab === "history"} onClick={() => showTab("history")}>
          History
        </button>
        <button type="button" className="zine-tab" aria-pressed={tab === "favorites"} onClick={() => showTab("favorites")}>
          Favorites{favorites ? ` (${favorites.length})` : ""}
        </button>
      </div>

      {error && <Notice title="Something didn't load">{error}</Notice>}
      {!history && !error && <p className="zine-note text-lg mt-6 text-zine-ink-muted">digging through the pile...</p>}

      {tab === "history" && history && (
        history.length === 0 ? (
          <div className="mt-6 text-center space-y-3">
            <p className="zine-note text-xl">no past outfits yet</p>
            <Link href="/roulette" className="zine-btn zine-btn-primary">
              Mix your first fit →
            </Link>
          </div>
        ) : (
          <div>
            {groupByDay(history).map((day) => (
              <section key={day.key} aria-label={issueDate(day.date)} className="mt-5">
                <h2 className="flex items-baseline justify-between border-b-2 border-zine-ink pb-1">
                  <span className="zine-display text-[26px]">{issueDate(day.date)}</span>
                  <span className="text-[10px] font-bold uppercase">
                    {day.outfits.length} outfit{day.outfits.length === 1 ? "" : "s"}
                  </span>
                </h2>
                <ul>
                  {day.outfits.map((o) =>
                    renaming === o.id ? (
                      <li key={o.id} className="border-b-[1.5px] border-dashed border-zine-ink">
                        <RenameForm outfit={o} onSaved={renamed} onCancel={() => setRenaming(null)} />
                      </li>
                    ) : (
                    <li key={o.id} className="flex items-center border-b-[1.5px] border-dashed border-zine-ink">
                      {/* The divider runs under the Rename button too, so it sits on the row, not the link. */}
                      <Link
                        href={`/roulette/result/${o.id}`}
                        className="zine-row flex-1 min-w-0 flex items-center gap-3 py-2"
                        style={{ borderBottom: "none" }}
                      >
                        <OutfitThumb items={o.items} />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[11px] font-bold uppercase">
                            {issueLabel(o.created_at, o.edition)} · {issueTime(o.created_at)}
                            {o.is_favorite && <span className="text-zine-tomato-text" aria-label="favorite"> ♥</span>}
                          </span>
                          <span className="block zine-note text-[16px] leading-snug truncate">{outfitTitle(o)}</span>
                          {o.custom_name && (
                            <span className="block text-[10px] text-zine-ink-muted truncate">{outfitNames(o.items)}</span>
                          )}
                          <span className="block text-[10px] text-zine-ink-muted mt-0.5">{meta(o)}</span>
                        </span>
                        <StatusStamp status={o.status} />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setRenaming(o.id)}
                        aria-label={`Rename ${outfitTitle(o)}`}
                        className="zine-link shrink-0 min-h-[44px] px-2 text-[10px] font-bold uppercase underline"
                      >
                        Rename
                      </button>
                    </li>
                    )
                  )}
                </ul>
              </section>
            ))}
          </div>
        )
      )}

      {tab === "favorites" && favorites && (
        favorites.length === 0 ? (
          <p className="zine-note text-xl mt-6">no favorites yet. tap the heart on a fit you love.</p>
        ) : (
          <ul className="grid grid-cols-2 md:grid-cols-4 gap-x-3.5 gap-y-5 pt-6 px-1">
            {favorites.map((o, i) => (
              <li key={o.id} className="relative">
                <Link
                  href={`/roulette/result/${o.id}`}
                  className="zine-polaroid zine-rot"
                  style={{ "--r": `${[-2, 1.5, 1, -1.5][i % 4]}deg` }}
                >
                  <span className="flex justify-center">
                    <OutfitThumb items={o.items} width={120} height={140} />
                  </span>
                  <span className="block zine-note text-[17px] mt-1.5 truncate">{outfitTitle(o)}</span>
                  <span className="block text-[10px] font-bold">{issueDate(o.created_at)} · {meta(o)}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => unfavorite(o.id)}
                  aria-label="Remove from favorites"
                  className="absolute -right-2 -top-3 w-11 h-11 rounded-full bg-zine-tomato-button border-[1.5px] border-zine-ink flex items-center justify-center"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="#FFFDF7" aria-hidden="true">
                    <path d="M12 20s-7-4.4-9-8.6C1.5 8 3.5 5 6.8 5c2 0 3.4 1.2 5.2 3.2C13.8 6.2 15.2 5 17.2 5c3.3 0 5.3 3 3.8 6.4C19 15.6 12 20 12 20z" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </>
  );
}

export default function HistoryPage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Past outfits" wide authWhat="your past outfits">
      {user && <BackIssues />}
    </ZineShell>
  );
}
