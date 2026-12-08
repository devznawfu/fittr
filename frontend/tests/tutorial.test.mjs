// Newcomer tutorial (2026-12-08): the getting-started checklist and the tour.
import { test } from "node:test";
import assert from "node:assert/strict";

import { checklist, piecesHint, tourSteps, TOUR } from "../src/lib/tutorial.js";

const top = { category: "upperwear", status: "ready" };
const bottom = { category: "lowerwear", status: "ready" };
const shoes = { category: "footwear", status: "ready" };

test("a brand-new account starts at step 1 with nothing done", () => {
  const c = checklist({ items: [], history: [] });
  assert.equal(c.next, "pieces");
  assert.equal(c.doneCount, 0);
  assert.equal(c.complete, false);
  assert.deepEqual(c.have, { top: false, bottom: false, shoes: false });
});

test("step 1 needs a top and a bottom; shoes are only suggested", () => {
  assert.equal(checklist({ items: [top], history: [] }).next, "pieces");
  const c = checklist({ items: [top, bottom], history: [] });
  assert.equal(c.steps[0].done, true);
  assert.equal(c.have.shoes, false);
  assert.equal(c.next, "outfit");
});

test("a piece that failed doesn't count; one still processing does", () => {
  assert.equal(checklist({ items: [top, { ...bottom, status: "failed" }], history: [] }).next, "pieces");
  assert.equal(checklist({ items: [top, { ...bottom, status: "processing" }], history: [] }).next, "outfit");
});

test("step 2 is any outfit; step 3 is an outfit you kept or wore", () => {
  const items = [top, bottom, shoes];
  assert.equal(checklist({ items, history: [{ status: "generated" }] }).next, "wear");
  assert.equal(checklist({ items, history: [{ status: "rejected" }] }).next, "wear");
  const done = checklist({ items, history: [{ status: "generated" }, { status: "worn" }] });
  assert.equal(done.next, null);
  assert.equal(done.complete, true);
  assert.equal(done.doneCount, 3);
  assert.equal(checklist({ items, history: [{ status: "accepted" }] }).complete, true);
});

test("missing data reads as not done, never as a crash", () => {
  const c = checklist({});
  assert.equal(c.next, "pieces");
});

test("the tour has four steps in order, each with a target and one sentence", () => {
  assert.deepEqual(TOUR.map((s) => s.target), ["reels", "lock", "new", "wear"]);
  TOUR.forEach((s) => assert.ok(s.text.length > 10 && s.text.length < 90, s.text));
});

test("a step whose target isn't on the page is skipped", () => {
  const steps = tourSteps((target) => target !== "lock");
  assert.deepEqual(steps.map((s) => s.target), ["reels", "new", "wear"]);
  assert.deepEqual(tourSteps(() => false), []);
});

test("step 1 says what you still need, not what you might have", () => {
  assert.equal(piecesHint({ top: false, bottom: false, shoes: false }), "Still need: a top and a bottom. Shoes help too.");
  assert.equal(piecesHint({ top: true, bottom: false, shoes: false }), "Got a top ✓. Still need: a bottom. Shoes help too.");
  assert.equal(piecesHint({ top: true, bottom: false, shoes: true }), "Got a top and shoes ✓. Still need: a bottom.");
  assert.equal(piecesHint({ top: false, bottom: true, shoes: false }), "Got a bottom ✓. Still need: a top. Shoes help too.");
});
