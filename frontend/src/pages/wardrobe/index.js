import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import ZineShell from "../../components/zine/ZineShell";
import GarmentPolaroid from "../../components/zine/GarmentPolaroid";
import AddPieceTile from "../../components/zine/AddPieceTile";
import Notice from "../../components/zine/Notice";
import { useAuth } from "../../hooks/useAuth";
import { itemsApi } from "../../lib/api";
import { CATEGORY_TABS, COLOR_HEX, addPieceHref, matchesTab } from "../../lib/zine";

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

  // Deep links: /wardrobe?category=footwear (or headwear), ?needs_review=true, ?color=navy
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
    (i) => matchesTab(i, category) && (!color || i.color === color) && (!toCheck || i.needs_review)
  );

  return (
    <>
      <div>
        <h1 className="zine-display text-[60px]">Your closet</h1>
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

      {/* Color filter: swatches with the name under each, so color is never
          the only signal. Tap again to clear. */}
      {colors.length > 1 && (
        <div className="flex gap-1 mt-3 overflow-x-auto -mx-1 px-1" role="group" aria-label="Color">
          {colors.map((c) => (
            <button
              key={c}
              type="button"
              className="zine-swatch shrink-0"
              aria-pressed={color === c}
              onClick={() => setColor(color === c ? "" : c)}
            >
              <span className="zine-swatch-dot" style={{ background: COLOR_HEX[c] || "#FFFDF7" }} aria-hidden="true" />
              {c}
            </button>
          ))}
        </div>
      )}

      {reviewCount > 0 && (
        <button
          type="button"
          aria-pressed={toCheck}
          onClick={() => setToCheck(!toCheck)}
          className={`mt-2 min-h-[44px] px-3 border-2 text-[11px] font-bold uppercase ${
            toCheck ? "bg-zine-tomato-button text-white border-zine-ink" : "border-dashed border-zine-ink"
          }`}
        >
          {toCheck ? "✓ " : "● "}Only the {reviewCount} to check
        </button>
      )}

      {error && <Notice title="Closet didn't load">{error}</Notice>}

      {!items && !error ? (
        <p className="zine-note text-lg mt-8 text-zine-ink-muted">loading your closet...</p>
      ) : items && items.length === 0 ? (
        <div className="zine-panel mt-6 p-6 text-center space-y-3">
          <p className="zine-display text-3xl">Nothing here yet</p>
          <p className="text-xs">Lay a piece flat on a plain floor and take a photo. fittr cuts it out and tags it.</p>
          <Link href="/wardrobe/upload" className="zine-btn zine-btn-primary">
            + Add your first piece
          </Link>
        </div>
      ) : (
        <>
          {shown.length === 0 && (
            <p className="zine-note text-lg mt-8">
              nothing in your closet matches that.{" "}
              <button
                type="button"
                className="underline min-h-[44px]"
                onClick={() => {
                  setCategory("");
                  setColor("");
                  setToCheck(false);
                }}
              >
                show everything
              </button>
            </p>
          )}
          {/* The add card stays first even on an empty tab, so you can fill it. */}
          <ul className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-6 pt-6 px-1">
            <li>
              <AddPieceTile href={addPieceHref(category)} />
            </li>
            {shown.map((item, i) => (
              <li key={item.id}>
                <GarmentPolaroid item={item} index={i} />
              </li>
            ))}
          </ul>
        </>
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
