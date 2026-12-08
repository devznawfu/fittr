import React from "react";
import LookStack from "../LookStack";
import { Seal } from "../../zine/Stamps";
import { LOOK, REELS, SCENES, SPIN, reelPos } from "../../../lib/walkthrough";

// Today, laid out like the real cover (components/zine/IssueCover.js), with
// the draw: New outfit is tapped, every reel spins through the closet and
// they stop head to toe on the look (the pay line marks the middle), then
// the seal lands. No date: the page is prerendered, so it would go stale.
const MS = SCENES.find((s) => s.id === "today").to - SCENES.find((s) => s.id === "today").from;

export default function TodayScene({ p, calm = false }) {
  const t = p * MS;
  const pos = Object.fromEntries(
    LOOK.map((piece, i) => [piece.slot, reelPos(t, i, LOOK.length, REELS[piece.slot].length, calm)])
  );
  const pressed = t >= SPIN.at - 250 && t < SPIN.at + 120;
  return (
    <div className="wt-paper absolute inset-0 flex flex-col px-3 pt-2.5 pb-3">
      <header className="flex items-end justify-between gap-2 border-b-2 border-zine-ink pb-1">
        <span className="zine-cover-mast" style={{ fontSize: 58 }}>fittr</span>
        <span className="text-right text-[9px] font-bold leading-tight uppercase pb-1">
          No. 001
          <br />
          today
          <br />
          everyday edition
        </span>
      </header>
      <div className="mt-1.5">
        <p className="zine-display text-[26px] leading-[0.9]">28°C &amp; clear</p>
        <p className="zine-note text-[14px] leading-tight mt-0.5">no rain on the forecast</p>
      </div>
      <div className="zine-payline relative flex-1 min-h-0 my-1.5 py-2">
        <LookStack pos={pos} />
      </div>
      <footer className="flex items-center justify-between gap-2">
        <span className={`zine-btn zine-btn-primary text-[13px] px-3 ${pressed ? "wt-pressed" : ""}`}>New outfit</span>
        <span className={p >= 0.34 ? "fx-stamp" : "invisible"}>
          <Seal big="91" caption="match" size={58} />
        </span>
      </footer>
    </div>
  );
}
