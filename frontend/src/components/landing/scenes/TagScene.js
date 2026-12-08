import React from "react";
import ReceiptLine from "../../capture/ReceiptLine";
import { LOOK, PHOTO, TAGS, tagState } from "../../../lib/walkthrough";

// Scene 2 as the real processing receipt (components/capture/
// ProcessingReceipt.js, ReceiptResult.js): the receipt prints, the photo is
// taped in and its background falls away once SAM2 runs, the job's real
// steps fill the bar, then the tags print line by line and Approved lands.
// The bottom block keeps one height (unless a narrow still frame wraps a
// line), so the photo does not jump when it is filed.
export default function TagScene({ p }) {
  const s = tagState(p);
  return (
    <div className="wt-paper absolute inset-0 flex flex-col px-4 pt-3 pb-5">
      <p className="zine-note text-[14px] text-zine-ink-muted leading-none">step 3 of 3</p>
      <p className="zine-display text-[30px] leading-none mt-1">{s.done ? "Filed." : "Processing"}</p>

      <div className="wt-print zine-receipt zine-tilt-l flex-1 min-h-0 flex flex-col mt-3 mb-3 px-3 pt-3">
        <p className="zine-display text-[20px] leading-none text-center">fittr</p>
        <p className="text-[9px] text-center text-zine-ink-muted uppercase tracking-widest mt-1">adding to your closet</p>
        <div className="zine-dashed my-2" />

        <div className="relative flex-1 min-h-0 bg-zine-paper-light border-2 border-zine-ink flex items-center justify-center p-2">
          <span className="zine-tape -top-3 left-5" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
          <img src={PHOTO} alt="" className={`wt-fade absolute inset-2 w-[calc(100%-1rem)] h-[calc(100%-1rem)] object-cover ${s.cut ? "opacity-0" : "opacity-100"}`} />
          {/* eslint-disable-next-line @next/next/no-img-element -- small static file */}
          <img src={LOOK[1].src} alt="" className={`wt-fade relative max-h-full max-w-full object-contain ${s.cut ? "opacity-100" : "opacity-0"}`} />
        </div>

        <ul className="space-y-1 mt-2">
          <ReceiptLine label="Item" value="Top" />
          <ReceiptLine label="Status" value={s.done ? "done" : "processing"} />
        </ul>
        <div className="zine-dashed my-2" />

        <div className="min-h-[104px] shrink-0">
          {s.done ? (
            <>
              <ul className="space-y-1">
                {TAGS.slice(0, s.tags).map(([label, value]) => (
                  <ReceiptLine key={label} label={label} value={value} />
                ))}
              </ul>
              <div className="flex items-center justify-between gap-2 mt-2">
                <span
                  className={`zine-stamp text-[13px] ${s.stamp ? "wt-stamp" : "invisible"}`}
                  style={{ borderColor: "#1C1A17", color: "#1C1A17" }}
                >
                  Approved
                </span>
                <span className="zine-note text-[12px] text-zine-ink-muted">tags look confident</span>
              </div>
            </>
          ) : (
            <>
              <p className="text-[11px] leading-snug min-h-[2.4rem]">{s.step}</p>
              <div className="h-3.5 border-2 border-zine-ink bg-zine-card mt-1.5">
                <div className="h-full zine-halftone bg-zine-mustard transition-[width] duration-300" style={{ width: `${s.progress}%` }} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
