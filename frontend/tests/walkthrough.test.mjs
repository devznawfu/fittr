// Landing walkthrough (openspec/changes/landing-desktop): the timeline.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  COVER_LINES, LOOK, LOOP_MS, REELS, SCENES, TAGS, progressIn, reelPos, sceneAt, snapState, stage, startOf, tagState, wrap,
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
    assert.equal(REELS[p.slot][0], p.src, "a reel's first piece is the look's");
    assert.ok(REELS[p.slot].length >= 2, "a reel has other pieces to spin past");
  });
});

test("the look fills its area and never overflows it, at any screen height", () => {
  const total = LOOK.reduce((sum, p) => sum + p.share, 0);
  assert.ok(total > 0.9 && total <= 1, `shares add up to ${total}`);
  LOOK.forEach((p) => assert.ok(p.tuck >= 0, "a tuck pulls a piece up under the one above"));
  assert.equal(LOOK[0].tuck, 0);
});

test("the camera: checks pass in order, the hint follows, then the hold and the shot", () => {
  const start = snapState(0);
  assert.equal(start.passed, 0);
  assert.match(start.hint, /dark/i);
  assert.ok(start.zoom > 1, "it starts too close");
  const mid = snapState(0.5);
  assert.ok(mid.passed >= 4 && mid.passed < 6);
  assert.equal(mid.zoom, 1);
  const ready = snapState(0.7);
  assert.equal(ready.passed, 6);
  assert.match(ready.hint, /capturing/);
  assert.ok(ready.hold > 0 && ready.hold < 1);
  assert.equal(ready.shot, false);
  const end = snapState(1);
  assert.equal(end.hold, 1);
  assert.equal(end.shot, true);
  assert.equal(end.offset, 0);
});

test("the reels spin past other pieces and stop head to toe on the look", () => {
  const n = LOOK.length;
  for (let i = 0; i < n; i += 1) {
    const len = REELS[LOOK[i].slot].length;
    const before = reelPos(0, i, n, len);
    const after = reelPos(5000, i, n, len);
    assert.notEqual(((before % len) + len) % len, 0, "it starts on another piece");
    assert.equal(((after % len) + len) % len, 0, "it stops on the look's piece");
    assert.ok(after - before >= len, "it runs past at least one full turn");
  }
  const stopped = (i) => {
    const len = REELS[LOOK[i].slot].length;
    const end = reelPos(5000, i, n, len);
    for (let t = 0; t <= 5000; t += 20) if (reelPos(t, i, n, len) === end) return t;
    return Infinity;
  };
  for (let i = 1; i < n; i += 1) assert.ok(stopped(i) > stopped(i - 1), "row by row, head to toe");
  assert.ok(stopped(n - 1) - stopped(0) <= 900, "the spin stays short");
  const calmLast = (() => { const len = REELS[LOOK[n - 1].slot].length; const end = reelPos(5000, n - 1, n, len, true); for (let t = 0; t <= 5000; t += 20) if (reelPos(t, n - 1, n, len, true) === end) return t; return Infinity; })();
  assert.ok(calmLast < stopped(n - 1), "calm mode spins shorter");
});

test("the receipt: the pipeline's real steps in order, the cut-out, then the tags and the stamp", () => {
  const start = tagState(0);
  assert.equal(start.cut, false);
  assert.equal(start.done, false);
  assert.match(start.step, /Downloading/);
  let last = -1;
  for (let p = 0; p <= 1; p += 0.05) {
    const s = tagState(p);
    assert.ok(s.progress >= last, "the bar only fills");
    last = s.progress;
  }
  assert.ok(tagState(0.35).cut && !tagState(0.35).done, "cut out before it's filed");
  const end = tagState(1);
  assert.equal(end.done, true);
  assert.equal(end.progress, 100);
  assert.equal(end.tags, TAGS.length);
  assert.equal(end.stamp, true);
  assert.deepEqual(TAGS.map(([label]) => label), ["Type", "Color", "Style", "Weather"]);
});
