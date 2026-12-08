import React from "react";
import LookStack from "../LookStack";
import { Seal } from "../../zine/Stamps";

// Today, laid out like the real cover (components/zine/IssueCover.js):
// masthead and issue, the weather as the cover line, the look as reels that
// spin and stop head to toe, then barcode and the score seal. No date: the
// page is prerendered, and a build-time date would be wrong by tomorrow.
export default function TodayScene({ p }) {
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
      <div className="relative flex-1 min-h-0 my-1">
        <LookStack spin={p >= 0.08} />
      </div>
      <footer className="flex items-end justify-between">
        <span className="flex flex-col items-start gap-0.5" aria-hidden="true">
          <span className="zine-barcode w-[64px] h-[20px]" />
          <span className="text-[8px] font-bold tracking-[0.2em]">000001</span>
        </span>
        <span className={p >= 0.6 ? "fx-stamp" : "invisible"}>
          <Seal big="91" caption="match" size={62} />
        </span>
      </footer>
    </div>
  );
}
