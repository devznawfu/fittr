import React from "react";

/** One "LABEL ........ value" receipt row. */
export default function ReceiptLine({ label, value }) {
  return (
    <li className="flex items-baseline gap-2 text-xs">
      <span className="uppercase">{label}</span>
      <span className="flex-1 border-b-2 border-dotted border-zine-ink/40 translate-y-[-3px]" aria-hidden="true" />
      <span className="font-bold text-right">{value}</span>
    </li>
  );
}
