// The issue reels (2026-12-08): one slot-machine reel of your own
// clothes per body part. The pay line (each reel's centre piece) is the look.
// Pure helpers, so `npm test` covers the maths; the component is IssueReels.

import { SLOT_ORDER, slotOf } from "./zine.js";

/** i wrapped into 0..len-1 (works for negatives). */
export function wrap(i, len) {
  if (!len) return 0;
  return ((i % len) + len) % len;
}

function isSocks(item) {
  return (item?.subcategory || "").trim().toLowerCase() === "socks" || item?.capture_type === "socks";
}

function usable(item) {
  return item && (item.status === undefined || item.status === "ready");
}

/**
 * Reels for an outfit: one per slot the outfit fills, head to toe. Each reel
 * holds the closet's ready pieces for that slot, always including the
 * outfit's own piece. Shoes win over socks, as in the engine (CLAUDE.md
 * section 8 step 1). With the engine's `order` (slot -> item ids, best swap
 * first) a reel follows it, so the next piece is the next-best swap; pieces
 * the engine didn't rank go after, in closet order.
 */
export function buildReels(outfit, closet, order = null) {
  const picks = {};
  (outfit?.items || []).forEach((it) => {
    picks[slotOf(it)] = picks[slotOf(it)] || it;
  });
  return SLOT_ORDER.filter((slot) => picks[slot]).map((slot) => {
    let items = (closet || []).filter((it) => usable(it) && slotOf(it) === slot);
    if (slot === "footwear") {
      const shoes = items.filter((it) => !isSocks(it));
      if (shoes.length) items = shoes;
    }
    if (!items.some((it) => it.id === picks[slot].id)) items = [picks[slot], ...items];
    const ranked = order?.[slot];
    if (ranked?.length) {
      const rank = new Map(ranked.map((id, i) => [id, i]));
      items = items
        .map((it, i) => [rank.has(it.id) ? rank.get(it.id) : ranked.length + i, it])
        .sort((a, b) => a[0] - b[0])
        .map(([, it]) => it);
    }
    return { slot, items, pick: items.findIndex((it) => it.id === picks[slot].id) };
  });
}

/**
 * How many steps a reel travels forward to land on `to`: at least `loops`
 * full turns when it has somewhere to go, so a spin always looks like a spin.
 */
export function spinSteps(len, from, to, loops = 1) {
  if (len < 2) return 0;
  return wrap(to - from, len) + loops * len;
}

/** The pay line: slot -> item, with locked reels keeping their piece. */
export function payLine(reels, positions, locks = {}) {
  const line = {};
  reels.forEach((reel) => {
    const locked = locks[reel.slot];
    line[reel.slot] = locked || reel.items[wrap(Math.round(positions[reel.slot] ?? reel.pick), reel.items.length)];
  });
  return line;
}

/** True when the pay line is not exactly the engine's outfit (swiped or locked). */
export function isCustomLine(line, outfit) {
  const engine = {};
  (outfit?.items || []).forEach((it) => {
    engine[slotOf(it)] = it.id;
  });
  return Object.keys(line).some((slot) => line[slot]?.id !== engine[slot]);
}

/** Ease-out cubic, 0..1 -> 0..1: fast start, soft stop like a braking reel. */
export function easeOut(t) {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 3;
}

/**
 * When each reel stops (ms), head to toe, inside the 900 ms motion budget
 * (CLAUDE.md section 3 item 5): the first at `first`, the last by `total`.
 */
export function stopTimes(count, first = 480, total = 880) {
  if (count <= 1) return [first];
  const gap = (total - first) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(first + i * gap));
}

/** slot -> item id for a pay line (what /generate's `locked` and /score take). */
export function lineIds(line) {
  return Object.fromEntries(Object.entries(line || {}).filter(([, it]) => it).map(([slot, it]) => [slot, it.id]));
}

/**
 * `locked` for saving exactly this line: every slot on the line, and null for
 * the optional slots it leaves empty, so the engine adds nothing of its own.
 */
export function exactLocks(line) {
  const ids = lineIds(line);
  ["outerwear", "accessory", "footwear"].forEach((slot) => {
    if (!(slot in ids)) ids[slot] = null;
  });
  return ids;
}
