// Thrift Zine display helpers (head-to-toe order, receipt, stamps, dates).
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cardMeta,
  cardState,
  headToToe,
  isSameLocalDay,
  issueDate,
  outfitNames,
  pieceLabel,
  pieceNote,
  receiptLines,
  receiptNotes,
  scorePercent,
  statusStamp,
} from "../src/lib/zine.js";
import { formatTemp } from "../src/lib/prefs.js";

test("pieces are stacked head to toe by slot, falling back to category", () => {
  const items = [
    { id: "shoes", slot: "footwear" },
    { id: "top", slot: "top" },
    { id: "cap", category: "accessories" },
    { id: "jacket", slot: "outerwear" },
    { id: "jeans", category: "lowerwear" },
  ];
  assert.deepEqual(headToToe(items).map((i) => i.id), ["cap", "jacket", "top", "jeans", "shoes"]);
  assert.deepEqual(headToToe(undefined), []);
});

test("labels and notes come from the real tags", () => {
  assert.equal(pieceLabel({ subcategory: "sneakers", slot: "footwear" }), "SNEAKERS");
  assert.equal(pieceLabel({ slot: "bottom" }), "BOTTOM");
  assert.equal(pieceNote({ color: "navy", wear_count: 9 }), "navy, worn 9×");
  assert.equal(pieceNote({ color: "white", wear_count: 0 }), "white");
  assert.equal(cardMeta({ category: "footwear", wear_count: 0 }), "SHOES · NEW");
  assert.equal(cardMeta({ category: "upperwear", wear_count: 6 }), "TOP · WORN 6×");
  assert.equal(outfitNames([{ slot: "bottom", color: "navy", subcategory: "jeans" }, { slot: "top", color: "white", subcategory: "t-shirt" }]), "white t-shirt, navy jeans");
});

test("dateline is day + day.month", () => {
  assert.equal(issueDate(new Date(2026, 11, 6)), "SUN 06.12");
  assert.equal(issueDate("not a date"), "");
  assert.ok(isSameLocalDay(new Date().toISOString()));
  assert.ok(!isSameLocalDay("2001-01-01T12:00:00Z"));
});

test("every status gets its own stamp text, not only a color", () => {
  const texts = ["accepted", "worn", "rejected", "generated"].map((s) => statusStamp(s).text);
  assert.equal(new Set(texts).size, 4);
  assert.equal(statusStamp("something-new").text, "NEW");
});

test("score and receipt follow the section 8 formula", () => {
  assert.equal(scorePercent(0.864), 86);
  assert.equal(scorePercent(-0.2), 0);
  assert.equal(scorePercent(null), null);

  const lines = receiptLines({
    color_harmony: 0.92, weather_fit: 0.8, preference_similarity: 0.84,
    rejected_pair_penalty: 0, recent_penalty: 0.15, score: 0.71,
  });
  assert.deepEqual(lines.map((l) => l.value), ["92", "80", "84", "−0", "−15"]);
  assert.deepEqual(lines.slice(0, 3).map((l) => l.weight), ["×0.40", "×0.30", "×0.30"]);
  assert.equal(receiptLines(null), null);

  const notes = receiptNotes({ color_rule: "split-complementary", cold_start: true, relaxed_slots: ["outerwear"] });
  assert.equal(notes.length, 3);
  assert.match(notes[0], /split complementary/);
  assert.match(notes[2], /layer/);
});

test("temperatures convert only for display", () => {
  assert.equal(formatTemp(24, false), "24°C");
  assert.equal(formatTemp(24, true), "75°F");
  assert.equal(formatTemp(undefined, false), "");
});

test("unnamed pieces are called by what they are", async () => {
  const { displayName } = await import("../src/lib/zine.js");
  assert.equal(displayName({ name: "New Garment", color: "navy", subcategory: "cap" }), "navy cap");
  assert.equal(displayName({ name: "", color: "red", category: "footwear" }), "red shoes");
  assert.equal(displayName({ name: "Lucky socks", color: "red" }), "Lucky socks");
});

test("a closet card says when a piece is still processing or didn't take", () => {
  assert.deepEqual(cardState({ status: "processing", category: "upperwear" }),
    { sticker: "PROCESSING", line: "BEING TAGGED...", tone: "wait" });
  assert.deepEqual(cardState({ status: "failed", needs_review: true }),
    { sticker: "DIDN'T TAKE", line: "DELETE AND SHOOT AGAIN", tone: "alert" });
  assert.deepEqual(cardState({ status: "ready", needs_review: true }),
    { sticker: "CHECK ME?", line: "CHECK THE TAGS", tone: "alert" });
  assert.deepEqual(cardState({ category: "footwear", wear_count: 2 }),
    { sticker: null, line: "SHOES · WORN 2×", tone: null });
});

test("the closet's add tile opens the camera on the open tab's type", async () => {
  const { addPieceHref } = await import("../src/lib/zine.js");
  assert.equal(addPieceHref(""), "/wardrobe/upload");
  assert.equal(addPieceHref("footwear"), "/wardrobe/upload?type=shoes");
  assert.equal(addPieceHref("upperwear"), "/wardrobe/upload?type=top");
  // Bottoms could be pants, shorts or a skirt: let the user pick.
  assert.equal(addPieceHref("lowerwear"), "/wardrobe/upload");
});

test("closet tabs split accessories into headwear and the rest", async () => {
  const { matchesTab, cardMeta, addPieceHref } = await import("../src/lib/zine.js");
  const cap = { category: "accessories", subcategory: "cap" };
  const beanie = { category: "accessories", subcategory: "Beanie" };
  const belt = { category: "accessories", subcategory: "belt" };
  const tee = { category: "upperwear", subcategory: "t-shirt" };
  assert.ok(matchesTab(cap, "headwear") && matchesTab(beanie, "headwear"));
  assert.ok(!matchesTab(belt, "headwear") && matchesTab(belt, "accessories"));
  assert.ok(!matchesTab(cap, "accessories"));
  assert.ok(matchesTab(tee, "upperwear") && matchesTab(tee, "") && !matchesTab(tee, "headwear"));
  assert.equal(cardMeta(cap), "HEADWEAR · NEW");
  assert.equal(addPieceHref("headwear"), "/wardrobe/upload?type=cap");
});

test("an outfit's title: the user's name, else its pieces", async () => {
  const { outfitTitle } = await import("../src/lib/zine.js");
  const items = [{ slot: "top", color: "navy", subcategory: "t-shirt" }];
  assert.equal(outfitTitle({ custom_name: "Rainy Monday", items }), "Rainy Monday");
  assert.equal(outfitTitle({ custom_name: null, items }), "navy t-shirt");
  assert.equal(outfitTitle({ items: [], name: "Casual navy Look" }), "Casual navy Look");
});
