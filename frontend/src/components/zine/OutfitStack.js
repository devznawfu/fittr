import React from "react";
import Link from "next/link";
import Cutout from "./Cutout";
import { headToToe, pieceLabel, pieceNote, slotOf } from "../../lib/zine";

// Tallest a cut-out may be in each slot, so the stack reads like a body:
// cap small, top and layer medium, bottoms longest, shoes small.
const SLOT_HEIGHT = { accessory: 58, outerwear: 128, top: 128, bottom: 176, footwear: 66 };

/**
 * The head-to-toe outfit board (CLAUDE.md section 3 item 5): pieces stacked
 * accessory -> layer -> top -> bottom -> shoes by outfit_items.slot, each one
 * its real cut-out, with a numbered label on a leader line. `overlay` sits on
 * top of the board (score or feedback stamp).
 */
export default function OutfitStack({ items, scale = 1, overlay = null, linkPieces = true }) {
  const pieces = headToToe(items);

  return (
    <div className="zine-panel relative mt-4 px-2 pt-6 pb-4">
      <span className="zine-tape" style={{ left: 18, top: -11 }} aria-hidden="true" />
      <span className="zine-tape zine-tape-r" style={{ right: 26, top: -9 }} aria-hidden="true" />

      {pieces.length === 0 ? (
        <p className="zine-note text-lg text-center py-10 text-zine-ink-muted">no pieces on this board</p>
      ) : (
        <ol className="space-y-1" aria-label="Outfit, head to toe">
          {pieces.map((item, i) => {
            const slot = slotOf(item);
            const row = (
              <>
                <span className="w-[48%] shrink-0 flex justify-center items-center">
                  <Cutout item={item} maxHeight={Math.round((SLOT_HEIGHT[slot] || 110) * scale)} />
                </span>
                <span className="h-px bg-zine-ink w-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 pl-1.5 text-[10px] leading-snug">
                  <span className="bg-zine-ink text-zine-paper px-1 font-bold">{String(i + 1).padStart(2, "0")}</span>{" "}
                  <span className="font-bold">{pieceLabel(item)}</span>
                  <span className="block zine-note text-[15px] truncate">{pieceNote(item)}</span>
                </span>
              </>
            );
            return (
              <li key={item.id || i}>
                {linkPieces && item.id ? (
                  <Link href={`/wardrobe/item/${item.id}`} className="flex items-center min-h-[44px] hover:bg-zine-card/60">
                    {row}
                  </Link>
                ) : (
                  <div className="flex items-center min-h-[44px]">{row}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}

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
      className="zine-panel shrink-0 flex flex-col items-center justify-center gap-px overflow-hidden"
      style={{ width, height, borderWidth: 1.5 }}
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
