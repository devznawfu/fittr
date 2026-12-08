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

// Closet tabs. Most are an items.category; Headwear and Accessories split the
// accessories category by subcategory (display only: the data model and the
// engine's accessory slot are unchanged).
export const CATEGORY_TABS = [
  { id: "", label: "All" },
  { id: "upperwear", label: "Tops" },
  { id: "outerwear", label: "Layers" },
  { id: "lowerwear", label: "Bottoms" },
  { id: "footwear", label: "Shoes" },
  { id: "headwear", label: "Headwear" },
  { id: "accessories", label: "Accessories" },
];

// Accessory subcategories worn on the head (app/cv/classify.py labels).
const HEADWEAR = new Set(["cap", "beanie", "hat"]);

export function isHeadwear(item) {
  return (item?.category || "").toLowerCase() === "accessories" && HEADWEAR.has((item?.subcategory || "").toLowerCase());
}

/** Whether a piece shows under a closet tab ("" = All). */
export function matchesTab(item, tabId) {
  if (!tabId) return true;
  if (tabId === "headwear") return isHeadwear(item);
  if (tabId === "accessories") return (item?.category || "").toLowerCase() === "accessories" && !isHeadwear(item);
  return (item?.category || "").toLowerCase() === tabId;
}

// The closet's "+ Add a piece" tile opens the camera on the type that matches
// the open tab, where there is exactly one (Bottoms could be pants, shorts or
// a skirt, so it goes to the picker). Keys are capture types (CLAUDE.md 10.1).
const TAB_CAPTURE_TYPE = {
  upperwear: "top",
  outerwear: "jacket",
  footwear: "shoes",
  headwear: "cap",
};

export function addPieceHref(tabId) {
  const type = TAB_CAPTURE_TYPE[tabId];
  return type ? `/wardrobe/upload?type=${type}` : "/wardrobe/upload";
}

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

// Flat-lay board (Phase 6): one scale for the whole look. Height of each row
// at scale 1, and how far it tucks under the row above (top hem over the
// waistband, trouser hem over the shoes).
const FLAT_HEIGHT = { accessory: 58, torso: 172, bottom: 232, footwear: 78 };
const FLAT_TUCK = { accessory: 0, torso: 10, bottom: 26, footwear: 22 };

/**
 * Rows of the flat-lay, head to toe. A jacket shares the torso row with the
 * top (jacket "under", top "over"); alone it takes the row ("solo"). Each row
 * has a height, how far it tucks under the row above, and a z-index that
 * falls from head to toe so the upper piece lies on top.
 */
export function flatLay(items, scale = 1) {
  const bySlot = {};
  headToToe(items).forEach((it) => {
    const slot = slotOf(it);
    (bySlot[slot] = bySlot[slot] || []).push(it);
  });
  const rows = [];
  const push = (kind, pieces) => pieces.length && rows.push({ kind, pieces });
  push("accessory", (bySlot.accessory || []).slice(0, 1).map((item) => ({ item, role: "solo" })));
  const layer = (bySlot.outerwear || [])[0];
  const top = (bySlot.top || [])[0];
  if (layer && top) push("torso", [{ item: layer, role: "under" }, { item: top, role: "over" }]);
  else if (layer || top) push("torso", [{ item: layer || top, role: "solo" }]);
  push("bottom", (bySlot.bottom || []).slice(0, 1).map((item) => ({ item, role: "solo" })));
  push("footwear", (bySlot.footwear || []).slice(0, 1).map((item) => ({ item, role: "solo" })));
  return rows.map((row, i) => {
    const height = Math.round(FLAT_HEIGHT[row.kind] * scale);
    return {
      ...row,
      // Shorts stop at the knee: drawn at half the row, hanging from the
      // waistband, so the gap below reads as legs. The row (and everything
      // under it) keeps its height. Known from the tag, not the photo.
      pieces: row.pieces.map((p) => (isShorts(p.item) ? { ...p, drawHeight: Math.round(height / 2), anchor: "top" } : p)),
      height,
      tuck: i === 0 ? 0 : Math.round(FLAT_TUCK[row.kind] * scale),
      z: rows.length - i,
    };
  });
}

function isShorts(item) {
  return (item?.subcategory || "").trim().toLowerCase() === "shorts" || item?.capture_type === "shorts";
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
  const kind = isHeadwear(item) ? "Headwear" : CATEGORY_LABEL[(item?.category || "").toLowerCase()] || "Piece";
  const worn = item?.wear_count || 0;
  return `${kind} · ${worn > 0 ? `worn ${worn}×` : "new"}`.toUpperCase();
}

/**
 * What a closet card says about a piece: a sticker (or none), the line under
 * the name and its tone. Words always carry the state, never color alone.
 * items.status: processing -> ready | failed (CLAUDE.md section 5).
 */
export function cardState(item) {
  if (item?.status === "processing") return { sticker: "PROCESSING", line: "BEING TAGGED...", tone: "wait" };
  if (item?.status === "failed") return { sticker: "DIDN'T TAKE", line: "DELETE AND SHOOT AGAIN", tone: "alert" };
  if (item?.needs_review) return { sticker: "CHECK ME?", line: "CHECK THE TAGS", tone: "alert" };
  return { sticker: null, line: cardMeta(item), tone: null };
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

/** "No. 341", or "No. 341C" for the third issue printed that day (edition 2). */
export function issueLabel(value, edition = 0) {
  const d = value instanceof Date ? value : new Date(value);
  const letter = edition > 0 ? String.fromCharCode(65 + (edition % 26)) : "";
  return `No. ${issueNumber(d)}${letter}`;
}

/** "7:03 PM" in local time. */
export function issueTime(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/**
 * Back issues grouped by local day, newest day first, each outfit with its
 * edition that day (the day's first is 0 = "No. 341", the next "No. 341B").
 * Input is newest first, as GET /api/outfits/history returns it.
 */
export function groupByDay(outfits) {
  const days = [];
  const byKey = {};
  (outfits || []).forEach((o) => {
    const d = new Date(o.created_at);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (!byKey[key]) {
      byKey[key] = { key, date: d, outfits: [] };
      days.push(byKey[key]);
    }
    byKey[key].outfits.push(o);
  });
  days.forEach((day) => {
    const n = day.outfits.length;
    day.outfits = day.outfits.map((o, i) => ({ ...o, edition: n - 1 - i }));
  });
  return days;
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
  generated: { text: "NEW", tone: "mixed" },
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

/** An outfit's title: the user's own name, else its pieces, else the API name. */
export function outfitTitle(outfit) {
  return outfit?.custom_name || outfitNames(outfit?.items || []) || outfit?.name || "";
}

// Uploads without a name get the API default; show what it is instead.
// Capture-type labels too ("Top"): the API names pieces from their tags now,
// but an old row can still carry one until the startup backfill runs.
const DEFAULT_NAMES = new Set([
  "new garment", "untitled garment", "",
  "top", "jacket", "pants", "shorts", "skirt", "shoes", "socks", "cap",
]);

/** "navy cap" for an unnamed piece, else the name the user gave it. */
export function displayName(item) {
  const name = (item?.name || "").trim();
  if (!DEFAULT_NAMES.has(name.toLowerCase())) return name;
  return [item?.color, item?.subcategory || (CATEGORY_LABEL[item?.category] || "piece").toLowerCase()]
    .filter(Boolean)
    .join(" ");
}
