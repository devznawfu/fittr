import React, { useEffect, useState } from "react";
import Link from "next/link";
import ZineShell, { Dateline } from "../components/zine/ZineShell";
import Cutout from "../components/zine/Cutout";
import Notice from "../components/zine/Notice";
import ReceiptLine from "../components/capture/ReceiptLine";
import { useAuth } from "../hooks/useAuth";
import { analyticsApi } from "../lib/api";
import { CATEGORY_LABEL, COLOR_HEX, displayName } from "../lib/zine";

const WINDOWS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "Year" },
];

const asPiece = (it) => ({ ...it, processed_image_url: it.image_url });
const day = (iso) => (iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" }) : "never");

function PieceRow({ item, right }) {
  return (
    <li>
      <Link href={`/wardrobe/item/${item.id}`} className="zine-row flex items-center gap-3 min-h-[52px] py-1.5">
        <span className="w-10 h-10 shrink-0 flex items-center justify-center">
          <Cutout item={asPiece(item)} maxHeight={40} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block zine-note text-[16px] truncate">{displayName(item)}</span>
          <span className="block text-[10px] font-bold uppercase">{CATEGORY_LABEL[item.category] || item.category}</span>
        </span>
        <span className="text-[11px] font-bold text-right shrink-0">{right}</span>
      </Link>
    </li>
  );
}

/** Closet stats (extra feature): how much of the closet actually gets worn. */
function Stats() {
  const [windowDays, setWindowDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [ranking, setRanking] = useState("most");

  useEffect(() => {
    setData(null);
    setError("");
    analyticsApi
      .getWardrobeAnalytics(windowDays)
      .then((res) => setData(res.analytics))
      .catch((err) => setError(err.message || "Couldn't load your stats."));
  }, [windowDays]);

  const ranked = (ranking === "most" ? data?.most_worn : data?.least_worn) || [];

  return (
    <>
      <Dateline
        left={
          <Link href="/account" className="min-h-[44px] inline-flex items-center">
            ← You
          </Link>
        }
        right="Closet stats"
      />
      <h1 className="zine-display text-[54px] mt-1">
        What gets <span className="text-zine-tomato">worn</span>
      </h1>

      <div className="zine-tabs mt-3" role="group" aria-label="Time window">
        {WINDOWS.map((w) => (
          <button key={w.days} type="button" className="zine-tab" aria-pressed={windowDays === w.days} onClick={() => setWindowDays(w.days)}>
            {w.label}
          </button>
        ))}
      </div>

      {error && <Notice title="Stats didn't load">{error}</Notice>}
      {!data && !error && <p className="zine-note text-lg mt-6 text-zine-ink-muted">counting hangers...</p>}

      {data && (
        <>
          <section aria-label="Summary" className="zine-receipt mt-5 px-4 pt-4">
            <p className="text-center">
              <span className="zine-display text-[64px] text-zine-tomato leading-none">{data.utilization_rate}%</span>
              <span className="block text-[11px] font-bold uppercase mt-1">of your closet worn in {windowDays} days</span>
            </p>
            <div className="zine-dashed my-3" />
            <ul className="space-y-1.5">
              <ReceiptLine label="Pieces worn" value={`${data.worn_items_count} of ${data.total_items}`} />
              <ReceiptLine label="Times worn (logged)" value={data.total_wears} />
              <ReceiptLine label="Idle over 60 days" value={data.dormant_count} />
            </ul>
          </section>

          <h2 className="zine-display text-3xl mt-8">Forgotten pieces</h2>
          {data.dormant_items?.length ? (
            <ul className="mt-2 space-y-3">
              {data.dormant_items.map((it) => (
                <li key={it.id} className="zine-card p-2.5">
                  <Link href={`/wardrobe/item/${it.id}`} className="flex items-center gap-3 min-h-[44px]">
                    <span className="w-12 h-12 shrink-0 flex items-center justify-center">
                      <Cutout item={asPiece(it)} maxHeight={48} />
                    </span>
                    <span className="min-w-0">
                      <span className="block zine-note text-[17px] truncate">{displayName(it)}</span>
                      <span className="block text-[10px] font-bold uppercase text-zine-tomato-text">
                        {it.wear_count === 0 ? "never worn yet" : `last worn ${day(it.last_worn_at)}`}
                      </span>
                    </span>
                  </Link>
                  {it.styling_prompt && <p className="zine-note text-[15px] mt-1.5 border-t border-dashed border-zine-ink/50 pt-1.5">“{it.styling_prompt}”</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="zine-note text-lg mt-2">nothing forgotten. everything is in rotation.</p>
          )}

          <div className="zine-tabs mt-8" role="group" aria-label="Ranking">
            <button type="button" className="zine-tab" aria-pressed={ranking === "most"} onClick={() => setRanking("most")}>
              Most worn
            </button>
            <button type="button" className="zine-tab" aria-pressed={ranking === "least"} onClick={() => setRanking("least")}>
              Least worn
            </button>
          </div>
          <ol>
            {ranked.slice(0, 7).map((it) => (
              <PieceRow key={it.id} item={it} right={`${it.wear_count}× · ${day(it.last_worn_at)}`} />
            ))}
          </ol>

          <h2 className="zine-display text-3xl mt-8">The mix</h2>
          <table className="w-full mt-2 text-xs">
            <caption className="sr-only">Pieces per category</caption>
            <tbody>
              {(data.category_distribution || []).map((c) => (
                <tr key={c.category} className="zine-row">
                  <th scope="row" className="text-left font-bold uppercase py-2 w-24">
                    {CATEGORY_LABEL[c.category] || c.category}
                  </th>
                  <td className="py-2">
                    <span className="block h-3 bg-zine-ink" style={{ width: `${Math.max(2, c.percentage)}%` }} aria-hidden="true" />
                  </td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap w-20">
                    {c.count} · {c.percentage}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="flex flex-wrap gap-2 mt-4" aria-label="Top colors">
            {(data.color_distribution || []).slice(0, 8).map((c) => (
              <li key={c.color} className="flex items-center gap-1.5 border-2 border-zine-ink bg-zine-card px-2 py-1 text-xs">
                <span className="w-3 h-3 border border-zine-ink" style={{ background: COLOR_HEX[c.color] || "transparent" }} aria-hidden="true" />
                {c.color} <b>{c.percentage}%</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default function AnalyticsPage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Closet stats" authWhat="your closet stats">
      {user && <Stats />}
    </ZineShell>
  );
}
