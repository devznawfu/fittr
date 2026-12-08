// Newcomer tutorial (2026-12-08): what a new user should do next on Today,
// and the short tour of the outfit controls. Pure, so it's tested in node.

/**
 * The getting-started checklist, from data Today already loads.
 *   pieces  a top and a bottom: the two slots the engine needs
 *           (ai_engine.py); shoes are suggested, not required
 *   outfit  any outfit so far
 *   wear    an outfit you kept or wore
 * A piece that failed doesn't count; one still processing does (it's coming).
 */
export function checklist({ items, history } = {}) {
  const pieces = (items || []).filter((i) => i && i.status !== "failed");
  const has = (category) => pieces.some((i) => i.category === category);
  const have = { top: has("upperwear"), bottom: has("lowerwear"), shoes: has("footwear") };
  const outfits = history || [];
  const steps = [
    { id: "pieces", done: have.top && have.bottom },
    { id: "outfit", done: outfits.length > 0 },
    { id: "wear", done: outfits.some((o) => o && (o.status === "accepted" || o.status === "worn")) },
  ];
  const next = steps.find((s) => !s.done)?.id ?? null;
  const doneCount = steps.filter((s) => s.done).length;
  return { steps, have, next, doneCount, complete: next === null };
}

/** Step 1's line: what you have and what you still need (top and bottom; shoes suggested). */
export function piecesHint(have) {
  const got = [have.top && "a top", have.bottom && "a bottom", have.shoes && "shoes"].filter(Boolean);
  const need = [!have.top && "a top", !have.bottom && "a bottom"].filter(Boolean);
  const parts = [];
  if (got.length) parts.push(`Got ${got.join(" and ")} ✓.`);
  if (need.length) parts.push(`Still need: ${need.join(" and ")}.`);
  if (!have.shoes) parts.push("Shoes help too.");
  return parts.join(" ");
}

/** The tour of Today's outfit controls; each target is a data-tour attribute. */
export const TOUR = [
  { target: "reels", text: "Swipe a piece left or right to swap it for another from your closet." },
  { target: "lock", text: "Tap the lock to keep a piece when you change the rest." },
  { target: "new", text: "Get a different outfit for today. Locked pieces stay." },
  { target: "wear", text: "Wear this outfit, and fittr learns what you like." },
];

/** The tour steps whose target is on the page right now, in order. */
export function tourSteps(isPresent) {
  return TOUR.filter((s) => isPresent(s.target));
}
