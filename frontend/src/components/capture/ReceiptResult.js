import React from "react";
import ReceiptLine from "./ReceiptLine";

/** The finished garment on the receipt: taped-in cut-out, tags, review stamp. */
export default function ReceiptResult({ item }) {
  const range = item.weather_suitability;
  return (
    <div className="space-y-3">
      <div className="relative bg-zine-paper-light border-2 border-zine-ink h-56 flex items-center justify-center p-3">
        <span className="zine-tape -top-3 left-6" aria-hidden="true" />
        <img
          src={item.processed_image_url || item.raw_image_url}
          alt={`${item.name}, cut out`}
          className="max-h-full max-w-full object-contain"
        />
      </div>
      <ul className="space-y-1.5">
        <ReceiptLine label="Type" value={item.subcategory || item.category} />
        <ReceiptLine label="Category" value={item.category} />
        <ReceiptLine label="Color" value={[item.color, item.secondary_color].filter(Boolean).join(" / ")} />
        {item.style_tags?.length > 0 && <ReceiptLine label="Style" value={item.style_tags.join(", ")} />}
        {range?.min_temp !== undefined && (
          <ReceiptLine label="Weather" value={`${range.min_temp}–${range.max_temp} °C`} />
        )}
      </ul>
      <div className="flex items-center justify-between gap-3 pt-1">
        {item.needs_review ? (
          <span className="zine-stamp text-base">Check tags</span>
        ) : (
          <span className="zine-stamp text-base" style={{ borderColor: "#1C1A17", color: "#1C1A17" }}>
            Approved
          </span>
        )}
        <span className="zine-note text-sm text-zine-ink-muted text-right">
          {item.needs_review ? "a review dot marks it in your closet" : "tags look confident"}
        </span>
      </div>
    </div>
  );
}
