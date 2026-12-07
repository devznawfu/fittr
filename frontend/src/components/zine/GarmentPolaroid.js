import React from "react";
import Link from "next/link";
import Cutout from "./Cutout";
import { cardMeta, displayName } from "../../lib/zine";

// Background tints behind the cut-outs, cycled so the rack looks hand-made.
const TINTS = ["#F3E3B8", "#DCE0D0", "#D4DBEE", "#F2D4C9"];
const ANGLES = [-2, 1.5, 1, -1.5, -1, 2];

/**
 * One garment on the rack (closet grid). needs_review shows a "CHECK ME?"
 * sticker and a text line, so the review state is never color-only.
 */
export default function GarmentPolaroid({ item, index = 0 }) {
  const tint = TINTS[index % TINTS.length];
  const angle = ANGLES[index % ANGLES.length];

  return (
    <Link
      href={`/wardrobe/item/${item.id}`}
      className="zine-polaroid zine-rot hover:bg-zine-paper-light"
      style={{ "--r": `${angle}deg` }}
    >
      {item.needs_review ? (
        <span
          className="absolute -right-2 -top-3 z-[3] px-1.5 py-1 bg-zine-tomato-button text-white text-[10px] font-bold border-[1.5px] border-zine-ink zine-rot"
          style={{ "--r": "3deg" }}
        >
          CHECK ME?
        </span>
      ) : (
        index % 3 === 0 && <span className="zine-tape" style={{ left: "50%", marginLeft: -32, top: -10 }} aria-hidden="true" />
      )}
      <span className="zine-polaroid-img h-36" style={{ backgroundColor: tint }}>
        <Cutout item={item} maxHeight={128} className="p-1" />
      </span>
      <span className="block zine-note text-lg mt-1.5 truncate">{displayName(item)}</span>
      <span className={`block text-[10px] font-bold ${item.needs_review ? "text-zine-tomato-text" : ""}`}>
        {item.needs_review ? "CHECK THE TAGS" : cardMeta(item)}
      </span>
    </Link>
  );
}
