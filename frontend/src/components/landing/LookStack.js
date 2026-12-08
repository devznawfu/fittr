import React from "react";
import { LOOK, REELS } from "../../lib/walkthrough";

// The walkthrough's outfit, a flat-lay like Today's (one scale, each piece
// tucked under the one above), filling its parent's height. With `pos`
// (slot -> position, from reelPos) every row is a reel like Today's
// (components/zine/IssueReels.js): the piece on the pay line full size, its
// neighbours smaller, faded and grey at the sides, all sliding as it spins.
// Without `pos`, the look's pieces stand still.
const LAYER = { cap: 4, top: 3, bottom: 2, shoes: 1 }; // top hem over the waistband, and so on
const SPACING = { cap: 74, top: 128, bottom: 112, shoes: 88 }; // px between a reel's pieces

function wrap(i, len) {
  return ((i % len) + len) % len;
}

function Row({ piece, pos }) {
  const items = REELS[piece.slot];
  const spacing = SPACING[piece.slot];
  const slots = [];
  if (pos === undefined) {
    slots.push({ src: piece.src, offset: 0, key: "still" });
  } else {
    const base = Math.floor(pos);
    for (let k = -2; k <= 3; k += 1) {
      const i = base + k;
      slots.push({ src: items[wrap(i, items.length)], offset: i - pos, key: `${i}` });
    }
  }
  return (
    <div
      className="relative w-full shrink-0"
      style={{ height: `${piece.share * 100}%`, marginTop: -piece.tuck, zIndex: LAYER[piece.slot] }}
    >
      {slots.map(({ src, offset, key }) => {
        const far = Math.min(1, Math.abs(offset));
        return (
          // eslint-disable-next-line @next/next/no-img-element -- small static file
          <img
            key={key}
            src={src}
            alt=""
            className="absolute top-0 h-full object-contain"
            style={{
              left: "50%",
              width: spacing,
              marginLeft: -spacing / 2,
              transform: `translateX(${offset * spacing}px) scale(${1 - 0.3 * far})`,
              opacity: 1 - 0.72 * far,
              filter: far > 0.5 ? "grayscale(0.6)" : "none",
            }}
          />
        );
      })}
    </div>
  );
}

/** pos: {cap, top, bottom, shoes} reel positions, or undefined for the still look. */
export default function LookStack({ pos, className = "" }) {
  return (
    <div className={`flex flex-col items-center justify-center h-full overflow-hidden ${className}`}>
      {LOOK.map((piece) => (
        <Row key={piece.slot} piece={piece} pos={pos ? pos[piece.slot] : undefined} />
      ))}
    </div>
  );
}
