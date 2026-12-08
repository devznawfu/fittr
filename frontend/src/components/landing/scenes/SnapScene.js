import React from "react";
import { OUTLINES } from "../../../lib/capture/outlines";
import { PHOTO, stage } from "../../../lib/walkthrough";

// The guided camera (CLAUDE.md 10): checks pass one by one, the outline
// turns green, the shutter flashes. The 3:4 camera frame fits inside the
// screen (contain / meet), so the photo and the outline stay lined up.
const CHECKS = ["Good light", "Steady", "Plain background", "Fills the outline"];
const POINTS = OUTLINES.top[0].map(([x, y]) => `${x * 300},${y * 400}`).join(" ");

export default function SnapScene({ p }) {
  const passed = stage(p, [0.15, 0.3, 0.45, 0.6]);
  return (
    <div className="absolute inset-0 bg-[#2B2A27] overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
      <img src={PHOTO} alt="" className="absolute inset-0 w-full h-full object-contain" />
      <svg viewBox="0 0 300 400" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 w-full h-full" aria-hidden="true">
        <polygon points={POINTS} fill="none" stroke="#FFFFFF" strokeWidth="3" strokeDasharray="8 7" />
        <polygon
          points={POINTS}
          fill="none"
          stroke="#8FE3A1"
          strokeWidth="6"
          pathLength="100"
          strokeDasharray={`${passed * 25} 100`}
          className="wt-outline"
        />
      </svg>
      <ul className="absolute left-3 bottom-3 px-2 py-1 bg-[#1C1A17]/70 text-[11px] leading-5 font-bold text-white">
        {CHECKS.map((c, i) => (
          <li key={c} className={i < passed ? "text-[#8FE3A1]" : ""}>
            {i < passed ? "✓" : "●"} {c}
          </li>
        ))}
      </ul>
      {/* Not at p = 1 (the still strip): with animations off the flash would stay white. */}
      {p >= 0.82 && p < 1 && <div className="wt-flash absolute inset-0 bg-white pointer-events-none" />}
    </div>
  );
}
