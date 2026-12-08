import React from "react";
import Link from "next/link";
import Cutout from "./Cutout";
import { cardState, displayName } from "../../lib/zine";

// Background tints behind the cut-outs, cycled so the rack looks hand-made.
const TINTS = ["#F3E3B8", "#DCE0D0", "#D4DBEE", "#F2D4C9"];
const ANGLES = [-2, 1.5, 1, -1.5, -1, 2];

/**
 * One garment on the rack (closet grid). A piece to review, still processing
 * or that didn't take gets a sticker and a text line (cardState), so its state
 * is never color-only.
 */
export default function GarmentPolaroid({ item, index = 0 }) {
  const tint = TINTS[index % TINTS.length];
  const angle = ANGLES[index % ANGLES.length];
  const state = cardState(item);
  const stickerColor = state.tone === "wait" ? "bg-zine-mustard text-zine-ink" : "bg-zine-tomato-button text-white";

  return (
    <Link
      href={`/wardrobe/item/${item.id}`}
      className="zine-polaroid zine-rot"
      style={{ "--r": `${angle}deg` }}
    >
      {state.sticker ? (
        <span
          className={`absolute -right-2 -top-3 z-[3] px-1.5 py-1 ${stickerColor} text-[10px] font-bold border-[1.5px] border-zine-ink zine-rot`}
          style={{ "--r": "3deg" }}
        >
          {state.sticker}
        </span>
      ) : (
        index % 3 === 0 && <span className="zine-tape" style={{ left: "50%", marginLeft: -32, top: -10 }} aria-hidden="true" />
      )}
      <span className="zine-polaroid-img h-36" style={{ backgroundColor: tint }}>
        <Cutout item={item} maxHeight={128} className="p-1" />
      </span>
      <span className="block zine-note text-lg mt-1.5 truncate">{displayName(item)}</span>
      <span className={`block text-[10px] font-bold ${state.tone === "alert" ? "text-zine-tomato-text" : ""}`}>
        {state.line}
      </span>
    </Link>
  );
}
