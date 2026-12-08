import React from "react";
import { receiptLines, receiptNotes, scorePercent, statusStamp } from "../../lib/zine";

/** Round rubber stamp, e.g. "86 / MATCH" or "YES! / LOGGED". */
export function Seal({ big, caption, size = 82, angle = -3, className = "", style }) {
  return (
    <span
      className={`zine-seal ${className}`}
      style={{ width: size, height: size, "--r": `${angle}deg`, ...style }}
    >
      <span className="zine-seal-num" style={{ fontSize: Math.round(size * 0.37) }}>
        {big}
      </span>
      <span className="zine-seal-cap">{caption}</span>
    </span>
  );
}

/** Feedback status as a rectangular stamp (history rows). */
export function StatusStamp({ status }) {
  const { text, tone } = statusStamp(status);
  return <span className={`zine-status zine-status-${tone} shrink-0`}>{text}</span>;
}

/**
 * The score receipt (CLAUDE.md section 8): each term, its weight, the
 * penalties and the total, with the color rule and any relaxed slots in words.
 */
export function ScoreReceipt({ score, metrics, printing = false }) {
  const lines = receiptLines(metrics);
  const notes = receiptNotes(metrics);
  const total = scorePercent(score);

  return (
    <section
      aria-label="Score breakdown"
      className={`zine-receipt mt-4 px-3 pt-3 text-[11px] leading-relaxed ${printing ? "fx-receipt" : ""}`}
    >
      <p className="text-[10px] font-bold tracking-widest text-center uppercase">why this fit</p>
      <div className="zine-dashed my-2" />
      {lines ? (
        <ul>
          {lines.map((l) => (
            <li key={l.label} className="flex items-baseline gap-2">
              <span className="uppercase w-[9.5rem] shrink-0">{l.label}</span>
              <span className="flex-1 text-zine-ink-muted">{l.weight}</span>
              <span className="w-12 text-right font-bold">{l.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="zine-note text-[15px] text-zine-ink-muted">
          This fit was mixed before fittr kept the breakdown, so only the total is on file.
        </p>
      )}
      <div className="zine-dashed my-2" />
      <p className="flex justify-between font-bold uppercase">
        <span>Match score</span>
        <span>{total === null ? "—" : `${total}/100`}</span>
      </p>
      {notes.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {notes.map((n) => (
            <li key={n} className="zine-note text-[15px] leading-snug">
              {n}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
