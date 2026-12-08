// Landing walkthrough (openspec/changes/landing-desktop): the timeline.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COVER_LINES, LOOK, LOOP_MS, REEL_EXTRAS, SCENES, progressIn, sceneAt, stage, startOf, wrap,
} from "../src/lib/walkthrough.js";

test("four scenes in order fill the loop with no gaps", () => {
  assert.deepEqual(SCENES.map((s) => s.id), ["snap", "tag", "today", "wear"]);
  assert.equal(SCENES[0].from, 0);
  SCENES.slice(1).forEach((s, i) => assert.equal(s.from, SCENES[i].to));
  assert.equal(SCENES.at(-1).to, LOOP_MS);
  SCENES.forEach((s) => assert.ok(s.caption.length > 10 && s.title));
});

test("sceneAt and progressIn follow the clock, and it loops", () => {
  assert.equal(sceneAt(0).id, "snap");
  assert.equal(sceneAt(3999).id, "snap");
  assert.equal(sceneAt(4000).id, "tag");
  assert.equal(sceneAt(12000).id, "today");
  assert.equal(sceneAt(15999).id, "wear");
  assert.equal(sceneAt(LOOP_MS).id, "snap");
  assert.equal(sceneAt(-1).id, "wear");
  assert.equal(progressIn(2000), 0.5);
  assert.equal(progressIn(4000), 0);
  assert.equal(wrap(LOOP_MS + 5), 5);
});

test("each cover line jumps to a real scene, and every scene lights a line", () => {
  assert.deepEqual(COVER_LINES.map((l) => l.page), ["P.03", "P.07", "P.12"]);
  COVER_LINES.forEach((l) => assert.ok(SCENES.some((s) => s.id === l.scene)));
  SCENES.forEach((s) => assert.ok(COVER_LINES.some((l) => l.id === s.line)));
  assert.equal(startOf("today"), 8000);
  assert.equal(startOf("nope"), 0);
});

test("stage counts the marks passed", () => {
  assert.equal(stage(0, [0.2, 0.5]), 0);
  assert.equal(stage(0.2, [0.2, 0.5]), 1);
  assert.equal(stage(1, [0.2, 0.5]), 2);
});

test("the look is head to toe and every reel ends on its piece", () => {
  assert.deepEqual(LOOK.map((p) => p.slot), ["cap", "top", "bottom", "shoes"]);
  LOOK.forEach((p) => {
    assert.match(p.src, /^\/landing\/.+\.webp$/);
    assert.ok(REEL_EXTRAS[p.slot].length >= 1);
  });
});

test("the look fills its area and never overflows it, at any screen height", () => {
  const total = LOOK.reduce((sum, p) => sum + p.share, 0);
  assert.ok(total > 0.9 && total <= 1, `shares add up to ${total}`);
  LOOK.forEach((p) => assert.ok(p.tuck >= 0, "a tuck pulls a piece up under the one above"));
  assert.equal(LOOK[0].tuck, 0);
});
