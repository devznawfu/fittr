import React, { useMemo } from "react";
import { OUTLINES, outlineParts } from "../../lib/capture/outlines";

const PART_CHECKS = ["background", "in_frame", "fills", "type"]; // outline parts 1-4 (section 10.2)
const BRACKETS = ["M12 48 V12 H48", "M252 12 H288 V48", "M288 352 V388 H252", "M48 388 H12 V352"];

/**
 * Passed parts are solid green and thicker; waiting parts dashed white; a
 * check 6 that couldn't run is dotted gray. Color is never the only signal.
 */
function partStyle(value, isType) {
  if (value === true) return { stroke: "#8FE3A1", strokeWidth: 9 };
  if (isType && value === null) return { stroke: "#9A948A", strokeWidth: 5, strokeDasharray: "4 10" };
  return { stroke: "#FFFFFF", strokeWidth: 5, strokeDasharray: "14 10" };
}

/** The camera feed in a film strip, with the dimmer, brackets and outline. */
export default function Viewfinder({ videoRef, captureType, checks, camera, capturing }) {
  const parts = useMemo(() => outlineParts(OUTLINES[captureType.key]), [captureType.key]);
  const bracket = checks.steady ? { stroke: "#8FE3A1", strokeWidth: 7 } : { stroke: "#FFFFFF", strokeWidth: 4 };

  return (
    <div className="bg-zine-ink border-2 border-zine-ink zine-shadow">
      <div className="zine-sprockets" aria-hidden="true" />
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: "3 / 4" }}>
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="absolute inset-0 w-full h-full object-cover"
          aria-label={`Camera viewfinder for a ${captureType.label.toLowerCase()}`}
        />
        {/* Check 1: dimmed until the light is good. */}
        <div
          className="absolute inset-0 bg-zine-ink transition-opacity duration-300 pointer-events-none"
          style={{ opacity: checks.light ? 0 : 0.45 }}
          aria-hidden="true"
        />
        <svg
          viewBox="0 0 300 400"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        >
          {BRACKETS.map((d) => (
            <path key={d} d={d} fill="none" {...bracket} />
          ))}
          {parts.map((segments, p) =>
            segments.map((points, s) => (
              <polyline
                key={`${p}-${s}`}
                points={points.map(([x, y]) => `${x * 300},${y * 400}`).join(" ")}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
                {...partStyle(checks[PART_CHECKS[p]], PART_CHECKS[p] === "type")}
              />
            ))
          )}
        </svg>
        {camera === "starting" && (
          <p className="absolute inset-0 flex items-center justify-center text-zine-paper-light text-sm">
            Opening the camera...
          </p>
        )}
        {capturing && (
          <div className="absolute inset-0 flex items-center justify-center bg-zine-card/70">
            <span className="zine-stamp text-3xl bg-zine-card">Got it</span>
          </div>
        )}
      </div>
      <div className="zine-sprockets" aria-hidden="true" />
    </div>
  );
}
