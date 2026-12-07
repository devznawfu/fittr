// Guided capture checks 1-5 and the outlines (CLAUDE.md section 10.2), on
// synthetic frames. Run: npm test (node --test, no extra dependencies).
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ANALYSIS_HEIGHT as H,
  ANALYSIS_WIDTH as W,
  allGreen,
  analyzeFrame,
  buildContext,
  checkLight,
  createSteadyTracker,
  firstHint,
  toLuma,
} from "../src/lib/capture/checks.js";
import {
  CAPTURE_TYPES,
  OUTLINES,
  outlineBox,
  outlineParts,
  rasterizeOutline,
  scaleOutline,
} from "../src/lib/capture/outlines.js";

const BG = [222, 218, 208]; // a plain light sheet
const NAVY = [30, 40, 90];

function frameOf(pixel) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [r, g, b] = pixel(x, y);
      const i = (y * W + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { data, width: W, height: H };
}

const context = (type) => buildContext(OUTLINES[type], W, H);

function garmentFrame(type, { s = 0.9, dx = 0, dy = 0, bg = () => BG, color = NAVY } = {}) {
  const mask = rasterizeOutline(scaleOutline(OUTLINES[type], s, dx, dy), W, H);
  return frameOf((x, y) => (mask[y * W + x] ? color : bg(x, y)));
}

test("every capture type has an outline inside the frame", () => {
  assert.equal(CAPTURE_TYPES.length, 8);
  for (const { key } of CAPTURE_TYPES) {
    const box = outlineBox(OUTLINES[key]);
    assert.ok(box.x0 > 0.02 && box.y0 > 0.02 && box.x1 < 0.98 && box.y1 < 0.98, key);
    const mask = rasterizeOutline(OUTLINES[key], W, H);
    const area = mask.reduce((a, b) => a + b, 0) / mask.length;
    assert.ok(area > 0.1 && area < 0.7, `${key} area ${area}`);
  }
});

test("outline parts cover the whole perimeter in 4 pieces", () => {
  const parts = outlineParts(OUTLINES.top);
  assert.equal(parts.length, 4);
  const first = parts[0][0][0];
  const last = parts[3][0].at(-1);
  assert.deepEqual(first, last); // the 4 parts close the loop
});

test("a well-placed garment on a plain sheet passes checks 1, 3, 4, 5", () => {
  for (const { key } of CAPTURE_TYPES) {
    const result = analyzeFrame(garmentFrame(key), context(key));
    assert.deepEqual(result.checks, { light: true, background: true, in_frame: true, fills: true }, key);
  }
});

test("check 1: dark and bright frames fail with the right reason", () => {
  assert.equal(checkLight(toLuma(frameOf(() => [30, 30, 30]))).reason, "dark");
  assert.equal(checkLight(toLuma(frameOf(() => [240, 240, 240]))).reason, "bright");
  const glare = frameOf((x, y) => (y < 40 ? [255, 255, 255] : [120, 120, 120]));
  assert.equal(checkLight(toLuma(glare)).reason, "clipped");
  assert.equal(checkLight(toLuma(garmentFrame("top"))).pass, true);
});

test("check 2: steady only after 500 ms of small frame differences", () => {
  const tracker = createSteadyTracker();
  const a = toLuma(garmentFrame("top"));
  const b = toLuma(garmentFrame("top", { dx: 0.1 }));
  assert.equal(tracker.update(a, 0).pass, false); // no previous frame yet
  assert.equal(tracker.update(a, 100).pass, false); // still since 100
  assert.equal(tracker.update(a, 400).pass, false);
  assert.equal(tracker.update(a, 650).pass, true);
  assert.equal(tracker.update(b, 700).pass, false); // moved: starts over
});

test("check 3: a busy background fails", () => {
  const checker = (x, y) => ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 ? [40, 40, 40] : [230, 230, 230]);
  const result = analyzeFrame(garmentFrame("pants", { bg: checker }), context("pants"));
  assert.equal(result.checks.background, false);
  assert.equal(result.metrics.background.reason, "busy");
  assert.equal(result.checks.fills, false, "4 and 5 need a plain background first");
});

test("check 3: a garment the same color as the sheet fails", () => {
  const result = analyzeFrame(garmentFrame("skirt", { color: [214, 212, 200] }), context("skirt"));
  assert.equal(result.metrics.background.reason, "low_contrast");
});

test("check 4: a garment cut off by the frame edge fails", () => {
  const result = analyzeFrame(garmentFrame("pants", { s: 0.9, dy: 0.12 }), context("pants"));
  assert.equal(result.checks.background, true);
  assert.equal(result.checks.in_frame, false);
});

test("check 5: too small, too big and misaligned", () => {
  const small = analyzeFrame(garmentFrame("top", { s: 0.6 }), context("top"));
  assert.equal(small.metrics.fills.reason, "small");
  const big = analyzeFrame(garmentFrame("top", { s: 1.0 }), context("top"));
  assert.equal(big.metrics.fills.reason, "big");
  const off = analyzeFrame(garmentFrame("skirt", { s: 0.95, dx: 0.12 }), context("skirt"));
  assert.notEqual(off.checks.fills, true);
});

test("auto-capture waits for check 6 but accepts 'not checked'", () => {
  const ok = { light: true, steady: true, background: true, in_frame: true, fills: true };
  assert.equal(allGreen({ ...ok, type: true }), true);
  assert.equal(allGreen({ ...ok, type: null }), true); // server check unavailable
  assert.equal(allGreen({ ...ok, type: undefined }), false); // still waiting
  assert.equal(allGreen({ ...ok, type: false }), false);
  assert.equal(allGreen({ ...ok, fills: false, type: true }), false);
});

test("the hint names the first failing check", () => {
  const checks = { light: true, steady: false, background: false, in_frame: false, fills: false };
  assert.equal(firstHint(checks, {}), "Hold the phone still");
  const result = analyzeFrame(garmentFrame("top", { s: 0.6 }), context("top"));
  const hint = firstHint({ ...result.checks, steady: true }, result.metrics, "Top");
  assert.equal(hint, "Move closer until it fills the outline");
  assert.match(firstHint({ ...checks, steady: true, background: true, in_frame: true, fills: true, type: false }, {}, "Jacket"),
    /jacket/);
});
