import React from "react";
import Link from "next/link";

/** Error / info slip. Says what happened in words and offers the next step. */
export default function Notice({ title, children, action, tone = "error" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`mt-4 border-2 border-zine-ink p-3 text-xs leading-relaxed ${tone === "error" ? "bg-zine-card" : "bg-zine-paper-light"}`}
    >
      {title && (
        <p className="font-bold uppercase">
          {tone === "error" ? "✕ " : "● "}
          {title}
        </p>
      )}
      {children && <div className="mt-1">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** A failed mix, with the fix (set city, snap pieces) or a retry button. */
export function MixErrorNotice({ info, onRetry }) {
  if (!info) return null;
  return (
    <Notice
      title={info.title}
      action={
        info.href ? (
          <Link href={info.href} className="zine-btn zine-btn-paper">
            {info.cta}
          </Link>
        ) : info.retry && onRetry ? (
          <button type="button" onClick={onRetry} className="zine-btn zine-btn-paper">
            Try again
          </button>
        ) : null
      }
    >
      {info.text}
    </Notice>
  );
}
