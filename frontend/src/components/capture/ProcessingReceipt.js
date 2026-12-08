import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CHECKS } from "../../lib/capture/checks";
import ReceiptLine from "./ReceiptLine";
import ReceiptResult from "./ReceiptResult";

// After this long without a finished job, say so: the worker may be busy or
// down. The server fails a job nobody finishes (JOB_STALE_MINUTES).
const SLOW_MS = 30000;

const BACKEND_LABEL = {
  "sam2+openfashionclip": "SAM2 + OpenFashionCLIP",
  heuristic: "Stand-in (check the tags)",
};

/**
 * Step 3 (Thrift Zine screen 08): the upload as a receipt, filled in while the
 * CV job runs (polled every ~1.5 s), then the cut-out and its tags.
 */
export default function ProcessingReceipt({ captureType, checks, job, item, error, onAnother, onRetry, onRetake, retakeNote }) {
  const passed = checks ? CHECKS.filter(({ key }) => checks[key] === true).length : null;
  const notChecked = checks?.type === null;
  const done = Boolean(item);
  const progress = Math.max(5, Math.min(100, job?.progress ?? 5));
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (done || error) return undefined;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [done, error]);

  return (
    <section aria-labelledby="receipt-title" className="space-y-6">
      <div>
        <p className="zine-note text-lg text-zine-ink-muted">step 3 of 3</p>
        <h1 id="receipt-title" className="zine-display text-4xl">
          {error ? "That didn't work" : done ? "Filed." : "Processing"}
        </h1>
      </div>

      <div className="zine-receipt zine-tilt-l px-5 pt-5 max-w-sm">
        <p className="zine-display text-2xl text-center">fittr</p>
        <p className="text-[10px] text-center text-zine-ink-muted uppercase tracking-widest">adding to your closet</p>
        <div className="zine-dashed my-3" />
        <ul className="space-y-1.5">
          <ReceiptLine label="Item" value={captureType?.label || "Photo"} />
          <ReceiptLine
            label="Checks"
            value={checks ? `${passed}/6${notChecked ? " (type not checked)" : ""}` : "gallery photo"}
          />
          <ReceiptLine label="Status" value={error ? "failed" : done ? "done" : job?.status || "queued"} />
          {done && <ReceiptLine label="Engine" value={BACKEND_LABEL[item.cv_backend] || item.cv_backend} />}
        </ul>
        <div className="zine-dashed my-3" />

        {!done && !error && (
          <div>
            <p aria-live="polite" className="text-xs min-h-[2.5rem]">
              {job?.current_step || "Uploading the photo..."}
              {slow && (
                <span className="block mt-1 zine-note text-sm">
                  Taking longer than usual. Your photo is saved, so you can leave this page: the piece shows up
                  in your closet when it&apos;s done.
                </span>
              )}
            </p>
            <div
              className="h-4 border-2 border-zine-ink bg-zine-card mt-2"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label="Processing progress"
            >
              <div className="h-full zine-halftone bg-zine-mustard" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-zine-tomato-text font-bold">
            {error}
          </p>
        )}

        {done && <ReceiptResult item={item} />}
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        {error && onRetry && (
          <button type="button" className="zine-btn zine-btn-primary" onClick={onRetry}>
            Try again
          </button>
        )}
        {(done || error) && onRetake && (
          <button type="button" className="zine-btn zine-btn-paper" onClick={onRetake}>
            Retake photo
          </button>
        )}
        {(done || error) && (
          <button type="button" className="zine-btn zine-btn-paper" onClick={onAnother}>
            Add another
          </button>
        )}
        {done && (
          <Link href={`/wardrobe/item/${item.id}`} className="zine-btn zine-btn-primary">
            {item.needs_review ? "Fix tags" : "See it"}
          </Link>
        )}
        <Link href="/wardrobe" className="zine-btn zine-btn-paper">
          Closet
        </Link>
      </div>
      {done && onRetake && !retakeNote && (
        <p className="text-[11px] text-zine-ink-muted -mt-3">Retake photo deletes this piece and opens the camera again.</p>
      )}
      {retakeNote && (
        <p role="alert" className="text-xs text-zine-tomato-text font-bold -mt-3">
          {retakeNote}
        </p>
      )}
    </section>
  );
}
