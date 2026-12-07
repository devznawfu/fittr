import React from "react";
import { OUTLINES } from "../../lib/capture/outlines";

/** A capture type's outline as a small ink drawing (type picker stickers). */
export default function OutlineGlyph({ type, className = "", strokeWidth = 7 }) {
  const polygons = OUTLINES[type] || [];
  return (
    <svg viewBox="0 0 300 400" className={className} aria-hidden="true" focusable="false">
      {polygons.map((poly, i) => (
        <polygon
          key={i}
          points={poly.map(([x, y]) => `${x * 300},${y * 400}`).join(" ")}
          fill="#FFFDF7"
          stroke="#1C1A17"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
