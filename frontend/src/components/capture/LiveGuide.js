import React, { useRef } from "react";
import { allGreen, firstHint } from "../../lib/capture/checks";
import { useGuidedCamera } from "../../hooks/useGuidedCamera";
import CheckList from "./CheckList";
import Viewfinder from "./Viewfinder";

/** Step 2 (Thrift Zine screen 07): live camera with the green-light outline. */
export default function LiveGuide({ captureType, onCapture, onGallery, onBack }) {
  const galleryRef = useRef(null);
  const { videoRef, camera, checks, metrics, capturing, capture, stopCamera } = useGuidedCamera(
    captureType,
    onCapture
  );
  const noCamera = camera === "denied" || camera === "unavailable";
  const ready = allGreen(checks);
  const hint = camera === "live" ? firstHint(checks, metrics, captureType.label) : "";

  return (
    <section aria-labelledby="guide-title" className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="zine-note text-lg text-zine-ink-muted">step 2 of 3</p>
          <h1 id="guide-title" className="zine-display text-4xl">
            Shoot the <span className="text-zine-tomato">{captureType.label}</span>
          </h1>
          <p className="text-[11px] text-zine-ink-muted mt-1">{captureType.how}</p>
        </div>
        <button type="button" onClick={onBack} className="zine-btn zine-btn-paper shrink-0">
          &larr; Type
        </button>
      </div>

      {noCamera ? (
        <div className="zine-card zine-shadow p-5 space-y-3">
          <span className="zine-stamp text-lg">No camera</span>
          <p className="text-sm">
            {camera === "denied"
              ? "Camera access was blocked. Allow it in the browser's site settings, or pick a photo instead."
              : "The camera can't open here (it needs HTTPS or localhost, and a camera). Pick a photo instead."}
          </p>
          <p className="zine-note text-zine-ink-muted">
            Gallery photos skip the live checks, so the piece gets a review dot.
          </p>
          <button type="button" className="zine-btn zine-btn-primary w-full" onClick={() => galleryRef.current?.click()}>
            Choose from gallery
          </button>
        </div>
      ) : (
        <>
          <Viewfinder
            videoRef={videoRef}
            captureType={captureType}
            checks={checks}
            camera={camera}
            capturing={capturing}
          />
          <p aria-live="polite" className="zine-card px-3 py-2 text-sm font-bold min-h-[44px] flex items-center">
            {hint || " "}
          </p>
          <CheckList checks={checks} />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={capture}
              disabled={camera !== "live" || capturing}
              className={`zine-btn flex-1 text-base ${ready ? "zine-btn-primary" : "zine-btn-ink"}`}
            >
              {ready ? "Hold still..." : "Shoot anyway"}
            </button>
            <button type="button" onClick={() => galleryRef.current?.click()} className="zine-btn zine-btn-paper">
              Gallery
            </button>
          </div>
          <p className="zine-note text-sm text-zine-ink-muted">
            It shoots by itself once every check is green. &ldquo;Shoot anyway&rdquo; always works; the piece just
            gets a review dot.
          </p>
        </>
      )}

      <input
        ref={galleryRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            stopCamera();
            onGallery(file);
          }
        }}
      />
    </section>
  );
}
