import React from "react";
import { setPref } from "../../lib/prefs";
import { piecesHint } from "../../lib/tutorial";

// Getting started (newcomer tutorial, 2026-12-08): three steps on Today that
// tick themselves off from the closet and past outfits (lib/tutorial.js).
// Plain type and dashed rules: the cover stays the one hero on Today. The
// next step gets the highlighter; done / next / later differ in icon and
// words, never color alone.

const ICON = { done: "✓", next: "●", later: "○" };
const STATE_WORD = { done: "done", next: "next", later: "to do" };

function Step({ state, title, children }) {
  return (
    <li className={`flex gap-3 py-2 px-1 ${state === "next" ? "zine-start-next" : ""}`}>
      <span aria-hidden="true" className={`w-4 shrink-0 text-center font-bold ${state === "done" ? "" : "text-zine-ink-muted"}`}>
        {ICON[state]}
      </span>
      <span className="min-w-0">
        <span className={`block text-xs font-bold uppercase ${state === "done" ? "line-through decoration-2 text-zine-ink-muted" : ""}`}>
          {title}
          <span className="sr-only"> ({STATE_WORD[state]})</span>
        </span>
        {state === "next" && children && <span className="block text-[12px] leading-snug mt-1">{children}</span>}
      </span>
    </li>
  );
}

export default function StartChecklist({ list }) {
  if (!list || list.complete) return null;
  const state = (id) => {
    const step = list.steps.find((s) => s.id === id);
    if (step.done) return "done";
    return list.next === id ? "next" : "later";
  };

  return (
    <section aria-labelledby="start-title" className="mt-6 border-t-2 border-dashed border-zine-ink pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="start-title" className="text-xs font-bold uppercase tracking-[0.08em]">
          Getting started
        </h2>
        <span className="text-[11px] text-zine-ink-muted">{list.doneCount} of 3 done</span>
      </div>
      <ol className="mt-1">
        <Step state={state("pieces")} title="Add a top and a bottom">
          {piecesHint(list.have)} Tap <b>+ Add a piece</b> above to take a photo.
        </Step>
        <Step state={state("outfit")} title="Get today's outfit">
          Tap <b>Get today&apos;s outfit</b> above. fittr picks one from your clothes for today&apos;s weather.
        </Step>
        <Step state={state("wear")} title="Wear one you like">
          Like it? Tap <b>Wear this</b> above. Each outfit you wear teaches fittr your taste.
        </Step>
      </ol>
      <button
        type="button"
        onClick={() => setPref("startHidden", true)}
        className="text-[11px] underline underline-offset-2 text-zine-ink-muted min-h-[44px]"
      >
        Hide this
      </button>
    </section>
  );
}
