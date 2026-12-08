import React from "react";
import Link from "next/link";
import Cutout from "./Cutout";
import { displayName, flatLay, headToToe, slotOf } from "../../lib/zine";

// Where each piece of a two-piece torso row sits: the jacket lies behind and
// to the left, the top in front and to the right, like a styled flat-lay.
// The jacket is wider and mostly hidden, so it peeks out on one side.
const ROLE_STYLE = {
  under: { transform: "translateX(-9%) rotate(calc(-3deg * var(--zine-tilt)))", zIndex: 0 },
  over: { transform: "translateX(6%)", zIndex: 1 },
  solo: {},
};
const ROLE_WIDTH = { under: "max-w-[54%]", over: "max-w-[46%]", solo: "max-w-[58%]" };

// centerY: where the caption's middle sits in the row (px); by default the
// row's middle. A piece drawn shorter than its row (shorts) passes its own
// middle so the label sits beside the piece, not beside the gap under it.
function Caption({ item, number, side, link, centerY }) {
  const worn = item.wear_count || 0;
  const body = (
    <>
      <span className="zine-label text-[10px] font-bold tracking-[0.08em]">
        {String(number).padStart(2, "0")}
        {worn > 0 && <span className="text-zine-ink-muted"> · worn {worn}×</span>}
      </span>
      <span className="zine-label zine-note text-[16px] leading-[1.15]">{displayName(item)}</span>
    </>
  );
  const cls = `flex flex-col justify-center min-h-[44px] max-w-[96px] ${side === "left" ? "items-start text-left" : "items-end text-right"}`;
  return (
    <span
      role="listitem"
      className={`absolute top-1/2 -translate-y-1/2 z-20 ${side === "left" ? "left-0" : "right-0"}`}
      style={centerY != null ? { top: centerY } : undefined}
    >
      {link && item.id ? (
        <Link href={`/wardrobe/item/${item.id}`} className={`${cls} hover:underline`}>
          {body}
        </Link>
      ) : (
        <span className={cls}>{body}</span>
      )}
    </span>
  );
}

/**
 * The outfit as a look (CLAUDE.md section 3 item 5, Phase 6 flat-lay): pieces
 * head to toe by outfit_items.slot, all at one scale, each tucked under the
 * one above (top hem over the waistband, trouser hem over the shoes), a jacket
 * behind the top. Captions sit beside each piece and link to it.
 */
export default function OutfitStack({ items, scale = 1, overlay = null, linkPieces = true, className = "mt-4" }) {
  const rows = flatLay(items, scale);
  let number = 0;

  if (rows.length === 0) {
    return <p className="zine-note text-lg text-center py-10 text-zine-ink-muted">no pieces in this fit</p>;
  }

  return (
    <div className={`relative ${className}`}>
      <div role="list" aria-label="Outfit, head to toe" className="relative">
        {rows.map((row, r) => (
          <div
            key={row.kind}
            className="relative flex justify-center items-center"
            style={{ height: row.height, marginTop: -row.tuck, zIndex: row.z }}
          >
            {row.pieces.map(({ item, role, drawHeight, anchor }, p) => {
              number += 1;
              const side = row.pieces.length === 2 ? (p === 0 ? "left" : "right") : r % 2 === 0 ? "right" : "left";
              return (
                <React.Fragment key={item.id || `${row.kind}-${p}`}>
                  <span
                    className={`zine-piece absolute inset-0 flex justify-center pointer-events-none ${anchor === "top" ? "items-start" : "items-center"}`}
                    style={ROLE_STYLE[role]}
                    aria-hidden="true"
                  >
                    {drawHeight ? (
                      <Cutout item={item} label="" maxHeight={drawHeight} className={ROLE_WIDTH[role]} />
                    ) : (
                      <Cutout item={item} label="" maxHeight={row.height} className={`${ROLE_WIDTH[role]} h-full`} />
                    )}
                  </span>
                  <Caption
                    item={item}
                    number={number}
                    side={side}
                    link={linkPieces}
                    centerY={anchor === "top" && drawHeight ? Math.round(drawHeight / 2) : undefined}
                  />
                </React.Fragment>
              );
            })}
          </div>
        ))}
      </div>
      {overlay}
    </div>
  );
}

/** Tiny head-to-toe stack for lists (history rows, favorite cards). */
export function OutfitThumb({ items, height = 76, width = 54 }) {
  const pieces = headToToe(items);
  const share = { accessory: 0.14, outerwear: 0.26, top: 0.26, bottom: 0.34, footwear: 0.14 };
  const total = pieces.reduce((sum, it) => sum + (share[slotOf(it)] || 0.25), 0) || 1;
  return (
    <span
      className="shrink-0 flex flex-col items-center justify-center gap-px overflow-hidden bg-zine-paper-light"
      style={{ width, height }}
      aria-hidden="true"
    >
      {pieces.map((it, i) => (
        <Cutout
          key={it.id || i}
          item={it}
          label=""
          maxHeight={Math.max(8, Math.floor(((share[slotOf(it)] || 0.25) / total) * (height - 8)))}
        />
      ))}
    </span>
  );
}
