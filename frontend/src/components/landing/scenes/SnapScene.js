import React from "react";
import { OUTLINES, outlineParts } from "../../../lib/capture/outlines";
import { PHOTO, PHOTO_BG, snapState } from "../../../lib/walkthrough";

// Scene 1 as a phone camera, built from the real capture screen
// (components/capture/Viewfinder.js, LiveGuide.js; CLAUDE.md 10): film
// sprockets, the dimmer (light), the corner brackets (steady) and the
// outline's four parts turning green one by one, with the real hint on top.
// The photo starts too close and off-centre and settles into the outline.
// All green holds 0.8 s (the shutter ring fills), then it shoots by itself
// and the shot drops into the gallery thumbnail.
// The 3:4 photo fits inside the screen (contain / meet), so it and the
// outline stay lined up at any size; its own backdrop fills the rest of the
// viewfinder, so a zoom or shift reads as the phone moving. The brackets sit
// at the viewfinder's corners, like the real camera.
const PARTS = outlineParts(OUTLINES.top);
const BRACKETS = ["M12 48 V12 H48", "M252 12 H288 V48", "M288 352 V388 H252", "M48 388 H12 V352"];
const MODES = ["Jacket", "Top", "Pants", "Shoes"];
const RING = 2 * Math.PI * 25;

function partStyle(done) {
  return done
    ? { stroke: "#8FE3A1", strokeWidth: 9 }
    : { stroke: "#FFFFFF", strokeWidth: 5, strokeDasharray: "14 10" };
}

export default function SnapScene({ p }) {
  const s = snapState(p);
  const light = s.passed >= 1;
  const steady = s.passed >= 2;
  const allGreen = s.passed >= 6;
  return (
    <div className="absolute inset-0 bg-zine-ink text-white flex flex-col">
      <div className="flex items-center justify-center gap-2 px-3 h-9 shrink-0 text-[10px] font-bold">
        <span className={`px-1.5 py-0.5 border ${allGreen ? "border-[#8FE3A1] text-[#8FE3A1]" : "border-white/50"}`}>
          {s.passed}/6 ✓
        </span>
        <span className="leading-tight">{s.hint}</span>
      </div>
      <div className="zine-sprockets shrink-0" aria-hidden="true" />
      <div className="relative flex-1 min-h-0 overflow-hidden" style={{ background: PHOTO_BG }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
        <img
          src={PHOTO}
          alt=""
          className="absolute inset-0 w-full h-full object-contain"
          style={{ transform: `translate(${(s.offset * 100).toFixed(2)}%, ${(s.shake * 1.2).toFixed(2)}%) scale(${s.zoom.toFixed(3)})` }}
        />
        <div className="absolute inset-0 bg-zine-ink pointer-events-none" style={{ opacity: light ? 0 : 0.5 }} />
        <svg viewBox="0 0 300 400" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden="true">
          {BRACKETS.map((d) => (
            <path
              key={d}
              d={d}
              fill="none"
              vectorEffect="non-scaling-stroke"
              {...(steady ? { stroke: "#8FE3A1", strokeWidth: 5 } : { stroke: "#FFFFFF", strokeWidth: 3 })}
            />
          ))}
        </svg>
        <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 w-full h-full" aria-hidden="true">
          {PARTS.map((segments, part) =>
            segments.map((points, k) => (
              <polyline
                key={`${part}-${k}`}
                points={points.map(([x, y]) => `${x * 300},${y * 400}`).join(" ")}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
                {...partStyle(s.passed >= part + 3)}
              />
            ))
          )}
        </svg>
        {/* Not at p = 1 (the still strip): with animations off the flash would stay white. */}
        {s.shot && p < 1 && <div className="wt-flash absolute inset-0 bg-white pointer-events-none" />}
      </div>
      <div className="zine-sprockets shrink-0" aria-hidden="true" />
      <div className="flex justify-center gap-4 pt-2 text-[10px] font-bold uppercase tracking-[0.08em] shrink-0">
        {MODES.map((m) => (
          <span key={m} className={m === "Top" ? "text-[#E8B53A]" : "text-white/45"}>
            {m}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between px-6 pt-1.5 pb-3 shrink-0">
        <span className="w-11 h-11 border-2 border-white/60 overflow-hidden bg-black/40">
          {s.shot && (
            // eslint-disable-next-line @next/next/no-img-element -- small static file
            <img src={PHOTO} alt="" className="w-full h-full object-cover" />
          )}
        </span>
        <svg viewBox="0 0 60 60" width="58" height="58" aria-hidden="true">
          <circle cx="30" cy="30" r="25" fill="none" stroke="#FFFFFF" strokeWidth="3" />
          <circle
            cx="30"
            cy="30"
            r="25"
            fill="none"
            stroke="#8FE3A1"
            strokeWidth="4"
            strokeDasharray={`${(RING * s.hold).toFixed(1)} ${RING.toFixed(1)}`}
            transform="rotate(-90 30 30)"
          />
          <circle cx="30" cy="30" r="20" fill={s.shot && p < 0.9 ? "#8FE3A1" : "#FFFFFF"} />
        </svg>
        <span className="w-11" />
      </div>
    </div>
  );
}
