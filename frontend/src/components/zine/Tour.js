import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { readPrefs, setPref } from "../../lib/prefs";
import { tourSteps } from "../../lib/tutorial";

// The newcomer tour (2026-12-08): the first time an outfit with reels is on
// Today, four steps point at the real controls (data-tour targets). The target
// gets a 2px ink outline whose hard spread shadow dims the rest of the page
// (no blur); a paper note says what it does. Skip, Esc or the last step ends
// it for good (prefs.tourDone); Me -> "Show me around again" brings it back.

const START_AFTER_MS = 1000; // after the reels have stopped
const PAD = 6; // outline gap around the target
const GAP = 12; // between the target and the note
const EDGE = 12; // keep the note this far inside the window

function targetOf(name) {
  return typeof document === "undefined" ? null : document.querySelector(`[data-tour="${name}"]`);
}

export default function Tour({ ready }) {
  const [steps, setSteps] = useState(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [noteH, setNoteH] = useState(140);
  const noteRef = useRef(null);
  const nextRef = useRef(null);

  // Start once, a moment after the outfit is on screen, unless already seen.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => {
      if (readPrefs().tourDone) return;
      const found = tourSteps((name) => Boolean(targetOf(name)));
      if (found.length) {
        setIndex(0);
        setSteps(found);
      }
    }, START_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready]);

  const step = steps ? steps[index] : null;

  const measure = useCallback(() => {
    const el = step && targetOf(step.target);
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  // Bring the target into view, then follow it on scroll and resize.
  useEffect(() => {
    if (!step) return undefined;
    const el = targetOf(step.target);
    if (!el) {
      // It left the page (e.g. the outfit changed): end quietly.
      setSteps(null);
      return undefined;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
    measure();
    const settle = setTimeout(measure, 400);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(settle);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [step, measure]);

  useEffect(() => {
    if (noteRef.current) setNoteH(noteRef.current.offsetHeight);
  }, [step, rect]);

  const finish = useCallback(() => {
    setPref("tourDone", true);
    setSteps(null);
  }, []);
  const next = () => (index + 1 < steps.length ? setIndex(index + 1) : finish());

  // Focus the main button on each step (once the note is on screen); Esc
  // skips the tour.
  const shown = Boolean(rect);
  useEffect(() => {
    if (!step || !shown) return undefined;
    nextRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === "Escape") finish();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, shown, finish]);

  if (!step || !rect) return null;

  // The note goes below the target, or above it when there's no room; if
  // neither fits (a tall target on a small screen), it sits at the bottom of
  // the window (above the bottom nav), over the target's lower edge.
  const nav = document.querySelector(".zine-nav");
  const vh = Math.min(window.innerHeight, nav ? nav.getBoundingClientRect().top : window.innerHeight);
  const vw = window.innerWidth;
  const width = Math.min(320, vw - EDGE * 2);
  const below = rect.top + rect.height + PAD + GAP;
  const above = rect.top - PAD - GAP - noteH;
  let top;
  if (below + noteH <= vh - EDGE) top = below;
  else if (above >= EDGE) top = above;
  else top = vh - EDGE - noteH;
  const left = Math.max(EDGE, Math.min(rect.left + rect.width / 2 - width / 2, vw - EDGE - width));
  const last = index + 1 === steps.length;

  // Rendered at the shell's root, not inside <main>: main's enter motion
  // makes it its own layer, which would keep the tour under the bottom nav.
  const host = document.querySelector(".zine") || document.body;
  return createPortal(
    <div className="zine-tour" aria-live="polite">
      {/* Catches taps so nothing behind the tour fires by accident. */}
      <div className="fixed inset-0 z-50" aria-hidden="true" />
      <div
        className="zine-tour-ring fixed z-50 pointer-events-none"
        aria-hidden="true"
        style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
      />
      <div
        ref={noteRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Quick tour, step ${index + 1} of ${steps.length}`}
        aria-describedby="tour-text"
        className="zine-card zine-shadow fixed z-50 p-4"
        style={{ top, left, width }}
      >
        <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-zine-ink-muted">
          Quick tour · {index + 1} / {steps.length}
        </p>
        <p id="tour-text" className="text-sm leading-snug mt-1.5">
          {step.text}
        </p>
        <div className="flex gap-2 mt-3">
          <button type="button" onClick={finish} className="zine-btn zine-btn-paper flex-1">
            Skip
          </button>
          <button ref={nextRef} type="button" onClick={next} className="zine-btn zine-btn-primary flex-1">
            {last ? "Got it" : "Next →"}
          </button>
        </div>
      </div>
    </div>,
    host
  );
}
