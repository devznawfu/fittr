import React from "react";
import { CHECKS } from "../../lib/capture/checks";

/** The six checks with icon + text, so color is never the only signal. */
export default function CheckList({ checks }) {
  return (
    <ul className="zine-card p-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs" aria-label="Photo checks">
      {CHECKS.map(({ key, label }) => {
        const value = checks[key];
        const notChecked = key === "type" && value === null;
        const state = value === true ? "passed" : notChecked ? "not checked" : "waiting";
        return (
          <li key={key} className="flex items-center gap-2 min-h-[24px]">
            <span
              aria-hidden="true"
              className={`inline-flex w-5 h-5 shrink-0 items-center justify-center border-2 border-zine-ink text-[11px] font-bold ${
                value === true ? "bg-zine-pass" : notChecked ? "bg-zine-paper" : "bg-zine-card"
              }`}
            >
              {value === true ? "✓" : notChecked ? "–" : "●"}
            </span>
            <span className={value === true ? "font-bold" : "text-zine-ink-muted"}>
              {label}
              <span className="sr-only">: {state}</span>
              {notChecked && <span className="block text-[10px]">not checked</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
