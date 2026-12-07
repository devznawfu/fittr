import React, { useState } from "react";

/**
 * A garment's real cut-out (processed_image_url, transparent PNG), with the raw
 * photo as a fallback. If neither loads, a dashed placeholder says so instead
 * of a broken image icon.
 */
export default function Cutout({ item, maxHeight, className = "", label, onAspect }) {
  const sources = [item?.processed_image_url, item?.raw_image_url].filter(Boolean);
  const [index, setIndex] = useState(0);
  const src = sources[index];

  if (!src) {
    return (
      <span
        className={`inline-flex items-center justify-center border-2 border-dashed border-zine-ink/50 text-[9px] font-bold uppercase text-zine-ink-muted px-2 ${className}`}
        style={{ height: maxHeight ? Math.min(maxHeight, 64) : undefined, minWidth: 48 }}
      >
        no photo
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed, expiring API links; next/image can't cache them
    <img
      src={src}
      alt={label ?? item?.name ?? ""}
      loading="lazy"
      className={`object-contain max-w-full ${className}`}
      style={maxHeight ? { maxHeight } : undefined}
      onError={() => setIndex((i) => i + 1)}
      onLoad={onAspect ? (e) => onAspect(e.currentTarget.naturalWidth / (e.currentTarget.naturalHeight || 1)) : undefined}
    />
  );
}
