import React from "react";
import { Seal } from "../../zine/Stamps";
import { LOOK, REEL_EXTRAS } from "../../../lib/walkthrough";

// A light copy of Today's reels (the real ones need a signed-in closet):
// each row spins past other pieces and stops, head to toe; the seal lands.
const CELL = 150;

function Reel({ piece, index, spin }) {
  const strip = [...REEL_EXTRAS[piece.slot], ...REEL_EXTRAS[piece.slot], piece.src];
  const at = spin ? strip.length - 1 : 0;
  return (
    <div className="relative overflow-hidden" style={{ width: CELL, height: piece.h }}>
      <div
        className="wt-reel flex"
        style={{ width: CELL * strip.length, translate: `${-at * CELL}px 0`, transitionDelay: `${index * 110}ms` }}
      >
        {strip.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- small static file
          <img key={i} src={src} alt="" className="object-contain shrink-0" style={{ width: CELL, height: piece.h }} />
        ))}
      </div>
    </div>
  );
}

export default function TodayScene({ p }) {
  return (
    <div className="absolute inset-0 bg-zine-card">
      <div className="flex items-end justify-between border-b-2 border-zine-ink mx-3 mt-3 pb-1">
        <span className="zine-display text-zine-tomato text-[34px] leading-none">fittr</span>
        <span className="zine-display text-[15px] leading-none pb-1">28°C &amp; clear</span>
      </div>
      <div className="mt-3 flex flex-col items-center gap-1">
        {LOOK.map((piece, i) => (
          <Reel key={piece.slot} piece={piece} index={i} spin={p >= 0.08} />
        ))}
      </div>
      {p >= 0.6 && (
        <span className="fx-stamp absolute right-3 bottom-3">
          <Seal big="91" caption="match" size={64} />
        </span>
      )}
    </div>
  );
}
