import React from "react";
import { LOOK, REEL_EXTRAS } from "../../lib/walkthrough";

// The walkthrough's outfit: a flat-lay like Today's (one scale, each piece
// tucked under the one above). It fills its parent's height (each piece's
// `share`). With `spin`, each row is a reel that runs past other pieces and
// stops on the look's piece, head to toe; without it, the pieces stand still.
const CELL = 150; // reel cell width (px): wider than any piece at this size
const LAYER = { cap: 4, top: 3, bottom: 2, shoes: 1 }; // top hem over the waistband, and so on

function Row({ piece, index, spin }) {
  const strip = spin === undefined ? [piece.src] : [...REEL_EXTRAS[piece.slot], ...REEL_EXTRAS[piece.slot], piece.src];
  const at = spin ? strip.length - 1 : 0;
  return (
    <div
      className="relative overflow-hidden shrink-0"
      style={{ width: CELL, height: `${piece.share * 100}%`, marginTop: -piece.tuck, zIndex: LAYER[piece.slot] }}
    >
      <div
        className="wt-reel flex h-full"
        style={{ width: CELL * strip.length, translate: `${-at * CELL}px 0`, transitionDelay: `${index * 110}ms` }}
      >
        {strip.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- small static file
          <img key={i} src={src} alt="" className="h-full object-contain shrink-0" style={{ width: CELL }} />
        ))}
      </div>
    </div>
  );
}

/** spin: undefined = still pieces; false = reels at rest; true = reels stopped on the look. */
export default function LookStack({ spin, className = "" }) {
  return (
    <div className={`flex flex-col items-center justify-center h-full ${className}`}>
      {LOOK.map((piece, i) => (
        <Row key={piece.slot} piece={piece} index={i} spin={spin} />
      ))}
    </div>
  );
}
