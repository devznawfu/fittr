// Pure helpers for the Thrift Zine screens (no React, so `npm test` covers them).

// Head-to-toe order (CLAUDE.md section 3 item 5; same as the API's SLOT_ORDER).
export const SLOT_ORDER = ["accessory", "outerwear", "top", "bottom", "footwear"];

const CATEGORY_TO_SLOT = {
  upperwear: "top",
  lowerwear: "bottom",
  footwear: "footwear",
  outerwear: "outerwear",
  accessories: "accessory",
};

export const SLOT_LABEL = {
  accessory: "Accessory",
  outerwear: "Layer",
  top: "Top",
  bottom: "Bottom",
  footwear: "Shoes",
};

// Closet tabs (items.category values).
export const CATEGORY_TABS = [
  { id: "", label: "All" },
  { id: "upperwear", label: "Tops" },
  { id: "outerwear", label: "Layers" },
  { id: "lowerwear", label: "Bottoms" },
  { id: "footwear", label: "Shoes" },
  { id: "accessories", label: "Extras" },
];

export const CATEGORY_LABEL = {
  upperwear: "Top",
  outerwear: "Layer",
  lowerwear: "Bottom",
  footwear: "Shoes",
  accessories: "Accessory",
};

// The CV palette (backend app/cv/color.py), for swatches.
export const COLOR_HEX = {
  black: "#191919",
  white: "#F5F5F5",
  gray: "#808080",
  navy: "#141E41",
  beige: "#E1D7C3",
  terracotta: "#E27D60",
  sage: "#85A389",
  olive: "#5F7350",
  brown: "#69412D",
  blue: "#3264B4",
  red: "#B42828",
  cream: "#F9F6F0",
  rust: "#B44B2D",
  burgundy: "#6E1928",
  mustard: "#DCAA32",
  khaki: "#BEAF82",
  denim: "#4B648C",
};
export const PALETTE = Object.keys(COLOR_HEX);

export function slotOf(item) {
  return item?.slot || CATEGORY_TO_SLOT[(item?.category || "").toLowerCase()] || "top";
}

/** Outfit pieces in head-to-toe order (accessory, layer, top, bottom, shoes). */
export function headToToe(items) {
  const rank = (it) => {
    const i = SLOT_ORDER.indexOf(slotOf(it));
    return i === -1 ? SLOT_ORDER.length : i;
  };
  return [...(items || [])].sort((a, b) => rank(a) - rank(b));
}

/** Short type label for a piece, e.g. "SNEAKERS" or "TOP". */
export function pieceLabel(item) {
  const sub = (item?.subcategory || "").trim();
  return (sub || SLOT_LABEL[slotOf(item)] || "Piece").toUpperCase();
}

/** Handwritten note under the label, e.g. "navy, worn 9×". */
export function pieceNote(item) {
  const parts = [];
  if (item?.color) parts.push(item.color);
  const worn = item?.wear_count || 0;
  if (worn > 0) parts.push(`worn ${worn}×`);
  return parts.join(", ") || item?.name || "";
}

/** Closet card meta line, e.g. "TOP · WORN 6×" or "SHOES · NEW". */
export function cardMeta(item) {
  const kind = CATEGORY_LABEL[(item?.category || "").toLowerCase()] || "Piece";
  const worn = item?.wear_count || 0;
  return `${kind} · ${worn > 0 ? `worn ${worn}×` : "new"}`.toUpperCase();
}

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const pad = (n) => String(n).padStart(2, "0");

/** Zine dateline, e.g. "SAT 06.12" (day.month), in local time. */
export function issueDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${DAYS[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
}

/** Issue number for the masthead: day of the year. */
export function issueNumber(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date - start) / 86400000);
}

export function isSameLocalDay(value, now = new Date()) {
  const d = new Date(value);
  return (
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  );
}

// outfits.status -> rubber stamp. Text differs per state, so color is never
// the only signal.
const STAMPS = {
  accepted: { text: "YES!", tone: "yes" },
  worn: { text: "WORN", tone: "worn" },
  rejected: { text: "NOPE", tone: "nope" },
  generated: { text: "MIXED", tone: "mixed" },
};
export function statusStamp(status) {
  return STAMPS[status] || STAMPS.generated;
}

/** 0..1 engine score -> whole number out of 100 (never below 0). */
export function scorePercent(score) {
  if (typeof score !== "number" || Number.isNaN(score)) return null;
  return Math.max(0, Math.min(100, Math.round(score * 100)));
}

/**
 * Score receipt rows (CLAUDE.md section 8):
 * 0.40 color + 0.30 weather + 0.30 taste - rejected pairs - recently shown.
 * Returns null when the outfit predates stored breakdowns.
 */
export function receiptLines(metrics) {
  if (!metrics || typeof metrics !== "object") return null;
  const pts = (v) => (typeof v === "number" ? Math.round(v * 100) : 0);
  const minus = (v) => (typeof v === "number" && v > 0 ? `−${Math.round(v * 100)}` : "−0");
  return [
    { label: "Color harmony", weight: "×0.40", value: String(pts(metrics.color_harmony)) },
    { label: "Weather fit", weight: "×0.30", value: String(pts(metrics.weather_fit)) },
    { label: "Your taste", weight: "×0.30", value: String(pts(metrics.preference_similarity)) },
    { label: "Rejected pairs", weight: "", value: minus(metrics.rejected_pair_penalty) },
    { label: "Recently shown", weight: "", value: minus(metrics.recent_penalty) },
  ];
}

/** Plain-words notes under the receipt (color rule, cold start, relaxed slots). */
export function receiptNotes(metrics) {
  if (!metrics) return [];
  const notes = [];
  if (metrics.color_rule) notes.push(`color rule: ${String(metrics.color_rule).replace(/[-_]/g, " ")}`);
  if (metrics.cold_start) notes.push("taste: no feedback yet, so it uses your closet's average");
  const relaxed = metrics.relaxed_slots || [];
  if (relaxed.length) {
    notes.push(`weather filter relaxed for: ${relaxed.map((s) => (SLOT_LABEL[s] || s).toLowerCase()).join(", ")}`);
  }
  return notes;
}

/** One-line list of an outfit's pieces, e.g. "white t-shirt, navy jeans". */
export function outfitNames(items) {
  return headToToe(items)
    .map((it) => [it.color, (it.subcategory || it.name || "").toLowerCase()].filter(Boolean).join(" "))
    .join(", ");
}

// Uploads without a name get the API default; show what it is instead.
const DEFAULT_NAMES = new Set(["new garment", "untitled garment", ""]);

/** "navy cap" for an unnamed piece, else the name the user gave it. */
export function displayName(item) {
  const name = (item?.name || "").trim();
  if (!DEFAULT_NAMES.has(name.toLowerCase())) return name;
  return [item?.color, item?.subcategory || (CATEGORY_LABEL[item?.category] || "piece").toLowerCase()]
    .filter(Boolean)
    .join(" ");
}
