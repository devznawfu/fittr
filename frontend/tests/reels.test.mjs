import test from "node:test";
import assert from "node:assert/strict";

import { buildReels, easeOut, exactLocks, isCustomLine, lineIds, payLine, spinSteps, stopTimes, wrap } from "../src/lib/reels.js";

const closet = [
  { id: "tee", category: "upperwear", status: "ready" },
  { id: "polo", category: "upperwear", status: "ready" },
  { id: "hoodie", category: "upperwear", status: "processing" },
  { id: "jeans", category: "lowerwear", status: "ready" },
  { id: "shorts", category: "lowerwear", status: "ready", subcategory: "shorts" },
  { id: "sneakers", category: "footwear", status: "ready", subcategory: "sneakers" },
  { id: "socks", category: "footwear", status: "ready", subcategory: "socks" },
  { id: "cap", category: "accessories", status: "ready" },
];
const outfit = {
  items: [
    { id: "jeans", slot: "bottom" },
    { id: "polo", slot: "top" },
    { id: "sneakers", slot: "footwear" },
  ],
};

test("one reel per slot the outfit fills, head to toe", () => {
  const reels = buildReels(outfit, closet);
  assert.deepEqual(reels.map((r) => r.slot), ["top", "bottom", "footwear"]);
  const top = reels[0];
  assert.deepEqual(top.items.map((i) => i.id), ["tee", "polo"], "ready pieces only, stable order");
  assert.equal(top.items[top.pick].id, "polo");
});

test("the footwear reel holds shoes, not socks, when shoes are owned", () => {
  const foot = buildReels(outfit, closet).find((r) => r.slot === "footwear");
  assert.deepEqual(foot.items.map((i) => i.id), ["sneakers"]);
  const sockOnly = buildReels(
    { items: [{ id: "socks", slot: "footwear" }] },
    closet.filter((i) => i.id !== "sneakers")
  )[0];
  assert.deepEqual(sockOnly.items.map((i) => i.id), ["socks"]);
});

test("the outfit's piece is always on its reel", () => {
  const reels = buildReels({ items: [{ id: "gone", slot: "top" }] }, closet);
  assert.equal(reels[0].items[reels[0].pick].id, "gone");
});

test("spins travel forward at least a full turn and land on the pick", () => {
  assert.equal(spinSteps(5, 1, 3), 2 + 5);
  assert.equal(spinSteps(5, 3, 1), 3 + 5);
  assert.equal(spinSteps(5, 2, 2), 5, "same piece still spins once");
  assert.equal(spinSteps(1, 0, 0), 0, "a one-piece reel doesn't move");
  for (let from = 0; from < 4; from += 1) {
    for (let to = 0; to < 4; to += 1) assert.equal(wrap(from + spinSteps(4, from, to), 4), to);
  }
});

test("pay line follows positions; a locked reel keeps its piece", () => {
  const reels = buildReels(outfit, closet);
  const at = { top: 1, bottom: 0, footwear: 0 };
  assert.deepEqual(Object.values(payLine(reels, at)).map((i) => i.id), ["polo", "jeans", "sneakers"]);
  assert.equal(isCustomLine(payLine(reels, at), outfit), false);
  const swiped = payLine(reels, { ...at, bottom: 1 });
  assert.equal(swiped.bottom.id, "shorts");
  assert.equal(isCustomLine(swiped, outfit), true);
  const locked = payLine(reels, { ...at, top: 0 }, { top: { id: "polo" } });
  assert.equal(locked.top.id, "polo");
  assert.equal(payLine(reels, { ...at, top: -1 }).top.id, "polo", "positions wrap");
});

test("reels stop head to toe inside the 900 ms motion budget", () => {
  const times = stopTimes(4);
  assert.equal(times[0], 480);
  assert.ok(times.at(-1) <= 900);
  times.slice(1).forEach((t, i) => assert.ok(t > times[i]));
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.5, "fast start, soft stop");
});

test("the engine's ranking orders a reel, best swap first", () => {
  const reels = buildReels(outfit, closet, { bottom: ["jeans", "shorts"], top: ["polo"] });
  const top = reels.find((r) => r.slot === "top");
  assert.deepEqual(top.items.map((i) => i.id), ["polo", "tee"], "unranked pieces go after");
  assert.equal(top.items[top.pick].id, "polo");
  const flipped = buildReels(outfit, closet, { bottom: ["shorts", "jeans"] }).find((r) => r.slot === "bottom");
  assert.deepEqual(flipped.items.map((i) => i.id), ["shorts", "jeans"]);
  assert.equal(flipped.items[flipped.pick].id, "jeans", "the pick follows the outfit, not the order");
});

test("a line becomes ids for /score, and exact locks for saving it", () => {
  const line = { top: { id: "polo" }, bottom: { id: "jeans" } };
  assert.deepEqual(lineIds(line), { top: "polo", bottom: "jeans" });
  assert.deepEqual(exactLocks(line), { top: "polo", bottom: "jeans", outerwear: null, accessory: null, footwear: null });
  assert.equal(exactLocks({ ...line, footwear: { id: "sneakers" } }).footwear, "sneakers");
});
