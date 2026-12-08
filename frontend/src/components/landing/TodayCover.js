import React from "react";
import LookStack from "./LookStack";
import { Seal } from "../zine/Stamps";

// Today's screen as the walkthrough shows it, laid out like the real cover
// (components/zine/IssueCover.js) and the real button row under it
// (pages/dashboard.js): masthead and issue, the weather as the cover line,
// the look on reels with the pay line, the seal, then Wear this / New
// outfit. Scenes 3 (the draw) and 4 (wear it) are the same screen, so the
// story reads as one: spin, then wear. No date: the page is prerendered.
/**
 * seal: {big, caption, land, size} or null; land = it stamps down now (else
 * it is already there). logged: the outfit is worn, so the main button reads
 * See it (as on the real Today).
 */
export default function TodayCover({ pos, seal, pressed, logged = false }) {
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
        <span key={seal ? seal.big : "none"} className={`absolute right-0 bottom-2 z-10 ${!seal ? "invisible" : seal.land ? "fx-stamp" : ""}`}>
          <Seal big={seal ? seal.big : "91"} caption={seal ? seal.caption : "match"} size={seal?.size || 64} />
        </span>
      </div>
      <div className="flex gap-2">
        <span className={`zine-btn zine-btn-primary flex-1 text-[13px] px-2 ${pressed === "wear" ? "wt-pressed" : ""}`}>
          {logged ? "See it →" : "Wear this →"}
        </span>
        <span className={`zine-btn zine-btn-paper text-[13px] px-2 ${pressed === "new" ? "wt-pressed" : ""}`}>
          New outfit
        </span>
      </div>
    </div>
  );
}
