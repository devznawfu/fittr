// Phase 6 (feel and finish): flat-lay layout, motion level, sound gate.
import { test } from "node:test";
import assert from "node:assert/strict";

import { flatLay, displayName, groupByDay, issueLabel } from "../src/lib/zine.js";
import { motionLevel, soundOn } from "../src/lib/motion.js";
import { DEFAULT_PREFS } from "../src/lib/prefs.js";

const fit = [
  { id: "shoes", slot: "footwear", color: "white", subcategory: "sneakers" },
  { id: "tee", slot: "top", color: "denim", subcategory: "t-shirt" },
  { id: "cap", slot: "accessory", color: "navy", subcategory: "cap" },
  { id: "jeans", slot: "bottom", color: "black", subcategory: "jeans" },
];

test("flat-lay rows run head to toe, each tucked under the one above", () => {
  const rows = flatLay(fit);
  assert.deepEqual(rows.map((r) => r.pieces.map((p) => p.item.id)), [["cap"], ["tee"], ["jeans"], ["shoes"]]);
  assert.equal(rows[0].tuck, 0);
  rows.slice(1).forEach((r) => assert.ok(r.tuck > 0, "every lower row tucks under the one above"));
  // The upper piece sits on top: z falls from head to toe.
  rows.slice(1).forEach((r, i) => assert.ok(r.z < rows[i].z));
});

test("a jacket shares the top's row, behind it", () => {
  const rows = flatLay([...fit, { id: "jacket", slot: "outerwear" }]);
  const torso = rows[1];
  assert.deepEqual(torso.pieces.map((p) => [p.item.id, p.role]), [["jacket", "under"], ["tee", "over"]]);
  assert.equal(rows.length, 4);
});

test("a jacket with no top takes the torso row alone", () => {
  const rows = flatLay([{ id: "jacket", slot: "outerwear" }, { id: "jeans", slot: "bottom" }]);
  assert.deepEqual(rows[0].pieces.map((p) => p.role), ["solo"]);
});

test("one scale for the whole look", () => {
  const small = flatLay(fit, 0.5);
  const big = flatLay(fit, 1);
  small.forEach((r, i) => assert.equal(r.height, Math.round(big[i].height * 0.5)));
  assert.deepEqual(flatLay([]), []);
});

test("shorts hang from the waistband at half height; the row keeps its height", () => {
  const withShorts = flatLay([...fit.filter((it) => it.id !== "jeans"), { id: "shorts", slot: "bottom", subcategory: "shorts" }]);
  const withJeans = flatLay(fit);
  assert.deepEqual(withShorts.map((r) => r.height), withJeans.map((r) => r.height));
  const piece = withShorts[2].pieces[0];
  assert.equal(piece.drawHeight, Math.round(withShorts[2].height / 2));
  assert.equal(piece.anchor, "top");
  // Found by the capture type too, and scaled with the look.
  const captured = flatLay([{ id: "s", slot: "bottom", capture_type: "shorts" }], 0.5)[0].pieces[0];
  assert.equal(captured.drawHeight, Math.round(flatLay([{ id: "j", slot: "bottom" }], 0.5)[0].height / 2));
  // Everything else is drawn to fill its row, as before.
  withJeans.forEach((r) => r.pieces.forEach((p) => assert.equal(p.drawHeight, undefined)));
});

test("cover lines: a typed name wins, else the tags", () => {
  assert.equal(displayName({ color: "denim", subcategory: "t-shirt" }), "denim t-shirt");
  assert.equal(displayName({ name: "Dad's hoodie", color: "gray", subcategory: "hoodie" }), "Dad's hoodie");
  assert.equal(displayName({ name: "Top", color: "navy", subcategory: "top" }), "navy top");
  assert.equal(displayName({ category: "footwear" }), "shoes");
});

test("motion: reduced motion wins, then calm mode", () => {
  assert.equal(motionLevel({ calm: false }, false), "full");
  assert.equal(motionLevel({ calm: true }, false), "calm");
  assert.equal(motionLevel({ calm: false }, true), "none");
  assert.equal(motionLevel({ calm: true }, true), "none");
});

test("sound: on by default, off with the switch or calm mode", () => {
  assert.equal(DEFAULT_PREFS.sound, true);
  assert.equal(soundOn(DEFAULT_PREFS), true);
  assert.equal(soundOn({ ...DEFAULT_PREFS, sound: false }), false);
  assert.equal(soundOn({ ...DEFAULT_PREFS, calm: true }), false);
});

test("back issues group by day with editions, oldest of the day first in letters", () => {
  const at = (d, h) => new Date(2026, 11, d, h).toISOString();
  const days = groupByDay([
    { id: "c", created_at: at(7, 19) },
    { id: "b", created_at: at(7, 12) },
    { id: "a", created_at: at(7, 8) },
    { id: "z", created_at: at(6, 9) },
  ]);
  assert.deepEqual(days.map((d) => d.outfits.map((o) => [o.id, o.edition])), [
    [["c", 2], ["b", 1], ["a", 0]],
    [["z", 0]],
  ]);
  assert.equal(issueLabel(new Date(2026, 11, 7), 0), "No. 341");
  assert.equal(issueLabel(new Date(2026, 11, 7), 2), "No. 341C");
  assert.deepEqual(groupByDay(undefined), []);
});
