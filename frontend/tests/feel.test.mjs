// Phase 6 (feel and finish): flat-lay layout, motion level, sound gate.
import { test } from "node:test";
import assert from "node:assert/strict";

import { drawAsPair, flatLay, displayName, groupByDay, issueLabel } from "../src/lib/zine.js";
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
  small.forEach((r, i) => assert.ok(Math.abs(r.height - big[i].height * 0.5) <= 1));
  assert.deepEqual(flatLay([]), []);
});

test("cover lines: a typed name wins, else the tags", () => {
  assert.equal(displayName({ color: "denim", subcategory: "t-shirt" }), "Denim t-shirt");
  assert.equal(displayName({ name: "Dad's hoodie", color: "gray", subcategory: "hoodie" }), "Dad's hoodie");
  assert.equal(displayName({ name: "Top", color: "navy", subcategory: "top" }), "Navy top");
  assert.equal(displayName({ category: "footwear" }), "Shoes");
  // A flagged piece's color is a guess: kept out until the tags are confirmed.
  assert.equal(displayName({ name: "Shorts", color: "sage", subcategory: "shorts", needs_review: true }), "Shorts");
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

test("every outfit keeps the same silhouette; only shorts and skirts get a shorter slot", () => {
  const jeans = flatLay([{ slot: "bottom", subcategory: "jeans" }])[0];
  const shorts = flatLay([{ slot: "bottom", subcategory: "shorts" }])[0];
  const skirt = flatLay([{ slot: "bottom", subcategory: "Skirt" }])[0];
  const pants = flatLay([{ slot: "bottom", subcategory: "pants" }])[0];
  assert.equal(pants.height, jeans.height);
  assert.ok(shorts.height < jeans.height * 0.6 && shorts.height > jeans.height * 0.5);
  assert.equal(skirt.height, shorts.height);
});

test("shoes tuck under a trouser hem, not under shorts", () => {
  const withJeans = flatLay([{ slot: "bottom", subcategory: "jeans" }, { slot: "footwear" }]);
  const withShorts = flatLay([{ slot: "bottom", subcategory: "shorts" }, { slot: "footwear" }]);
  assert.ok(withJeans[1].tuck > 0);
  assert.equal(withShorts[1].tuck, 0);
});

test("a single shoe or sock is drawn as a pair; a pair photo stays as it is", () => {
  const guided = { slot: "footwear", capture_type: "shoes" };
  assert.equal(drawAsPair(guided, null), true, "the guide always asks for one shoe");
  assert.equal(drawAsPair({ slot: "footwear" }, 2.5), true, "one shoe, side view");
  assert.equal(drawAsPair({ slot: "footwear", subcategory: "socks", capture_type: "socks" }, 2.2), true);
  assert.equal(drawAsPair({ slot: "footwear" }, 1.3), false, "already a pair");
  assert.equal(drawAsPair({ slot: "footwear" }, null), false, "not loaded yet");
  assert.equal(drawAsPair({ slot: "bottom" }, 3), false, "only footwear");
});
