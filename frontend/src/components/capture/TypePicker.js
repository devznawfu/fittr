import React from "react";
import { CAPTURE_TYPES } from "../../lib/capture/outlines";
import OutlineGlyph from "./OutlineGlyph";

/** Step 1 (Thrift Zine screen 06): what are you shooting? */
export default function TypePicker({ onPick }) {
  return (
    <section aria-labelledby="pick-title">
      <p className="zine-note text-lg text-zine-ink-muted">step 1 of 3</p>
      <h1 id="pick-title" className="zine-display text-5xl mt-1">
        What are you <span className="text-zine-tomato">shooting?</span>
      </h1>
      <p className="mt-3 text-xs leading-relaxed text-zine-ink-muted max-w-sm">
        Pick the type. The camera shows an outline for it and tells you when the photo is good.
      </p>

      <ul className="mt-6 grid grid-cols-2 gap-4">
        {CAPTURE_TYPES.map((t, i) => (
          <li key={t.key} className={i % 2 ? "zine-tilt-r" : "zine-tilt-l"}>
            <button
              type="button"
              onClick={() => onPick(t)}
              className="zine-card zine-shadow w-full min-h-[44px] p-3 text-left flex items-center gap-3 hover:bg-zine-paper-light active:translate-x-[2px] active:translate-y-[2px]"
            >
              <OutlineGlyph type={t.key} className="w-12 h-16 shrink-0" />
              <span className="min-w-0">
                <span className="zine-display text-2xl block">{t.label}</span>
                <span className="block text-[11px] leading-snug text-zine-ink-muted">{t.how}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
