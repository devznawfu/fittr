import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell from "../../components/zine/ZineShell";
import GarmentPolaroid from "../../components/zine/GarmentPolaroid";
import Notice from "../../components/zine/Notice";
import { useAuth } from "../../hooks/useAuth";
import { itemsApi } from "../../lib/api";
import { CATEGORY_TABS } from "../../lib/zine";

/**
 * CLOSET ("The Rack"): every garment as a polaroid, with category tabs, a
 * color filter and a "to check" filter for low-confidence tags. The whole
 * closet is loaded once and filtered here, so the counts stay right.
 */
function Rack() {
  const router = useRouter();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("");
  const [color, setColor] = useState("");
  const [toCheck, setToCheck] = useState(false);

  // Deep links: /wardrobe?category=footwear, ?needs_review=true, ?color=navy
  useEffect(() => {
    if (!router.isReady) return;
    setCategory(String(router.query.category || ""));
    setColor(String(router.query.color || ""));
    setToCheck(router.query.needs_review === "true");
  }, [router.isReady, router.query.category, router.query.color, router.query.needs_review]);

  useEffect(() => {
    itemsApi
      .getItems()
      .then((data) => setItems(data.items || []))
      .catch((err) => setError(err.message || "Couldn't load your closet."));
  }, []);

  const colors = useMemo(() => [...new Set((items || []).map((i) => i.color).filter(Boolean))].sort(), [items]);
  const reviewCount = (items || []).filter((i) => i.needs_review).length;
  const shown = (items || []).filter(
    (i) => (!category || i.category === category) && (!color || i.color === color) && (!toCheck || i.needs_review)
  );

  return (
    <>
      <div>
        <h1 className="zine-display text-[60px]">The rack</h1>
        {items && (
          <span className="block text-[11px] font-bold mt-1 uppercase">
            {items.length} piece{items.length === 1 ? "" : "s"}
            {reviewCount > 0 && ` · ${reviewCount} to check`}
          </span>
        )}
      </div>

      <div className="zine-tabs mt-3" role="group" aria-label="Category">
        {CATEGORY_TABS.map((t) => (
          <button key={t.id} type="button" className="zine-tab" aria-pressed={category === t.id} onClick={() => setCategory(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <label htmlFor="color-filter" className="text-[11px] font-bold uppercase">
          Color
        </label>
        <select
          id="color-filter"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="zine-input w-auto text-xs pr-6"
        >
          <option value="">any</option>
          {colors.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {reviewCount > 0 && (
          <button
            type="button"
            aria-pressed={toCheck}
            onClick={() => setToCheck(!toCheck)}
            className={`min-h-[44px] px-3 border-2 text-[11px] font-bold uppercase ${
              toCheck ? "bg-zine-tomato-button text-white border-zine-ink" : "border-dashed border-zine-ink"
            }`}
          >
            {toCheck ? "✓ " : "● "}To check ({reviewCount})
          </button>
        )}
      </div>

      {error && <Notice title="Closet didn't load">{error}</Notice>}

      {!items && !error ? (
        <p className="zine-note text-lg mt-8 text-zine-ink-muted">flipping through the rack...</p>
      ) : items && items.length === 0 ? (
        <div className="zine-panel mt-6 p-6 text-center space-y-3">
          <p className="zine-display text-3xl">Nothing here yet</p>
          <p className="text-xs">Lay a piece flat on a plain floor and snap it. fittr cuts it out and tags it.</p>
          <Link href="/wardrobe/upload" className="zine-btn zine-btn-primary">
            + Snap your first piece
          </Link>
        </div>
      ) : shown.length === 0 && items ? (
        <p className="zine-note text-lg mt-8">nothing matches that filter.</p>
      ) : (
        <ul className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-6 pt-6 px-1">
          {shown.map((item, i) => (
            <li key={item.id}>
              <GarmentPolaroid item={item} index={i} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function WardrobePage() {
  const { user } = useAuth();
  return (
    <ZineShell title="Closet" wide authWhat="your closet">
      {user && <Rack />}
    </ZineShell>
  );
}
