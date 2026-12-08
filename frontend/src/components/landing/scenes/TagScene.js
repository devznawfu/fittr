import React from "react";
import { LOOK, PHOTO, TAGGED, stage } from "../../../lib/walkthrough";

// The background falls away (SAM2), then the receipt prints the tags.
const STEPS = ["Queued ✓", "Cut out (SAM2) ✓", "Tagged (OpenFashionCLIP) ✓"];

export default function TagScene({ p }) {
  const cut = p >= 0.12;
  const shown = stage(p, [0.3, 0.42, 0.54, 0.68]);
  return (
    <div className="absolute inset-0 bg-zine-card">
      <div className="absolute inset-x-0 top-4 h-[56%] flex items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
        <img src={PHOTO} alt="" className={`wt-fade absolute h-full object-cover ${cut ? "opacity-0" : "opacity-100"}`} />
        {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
        <img src={LOOK[1].src} alt="" className={`wt-fade relative h-[78%] object-contain ${cut ? "opacity-100" : "opacity-0"}`} />
      </div>
      <div className="absolute left-4 right-4 bottom-4 bg-white border border-dashed border-zine-ink-muted px-3 py-2 text-[10px] leading-5 font-bold uppercase">
        <p className="text-center text-zine-ink-muted tracking-widest">adding to your closet</p>
        {STEPS.map((s, i) => (
          <p key={s} className={`wt-line ${i < shown ? "is-on" : ""}`}>{s}</p>
        ))}
        <p className={`wt-line text-zine-tomato-text ${shown >= 4 ? "is-on" : ""}`}>{TAGGED}</p>
      </div>
    </div>
  );
}
