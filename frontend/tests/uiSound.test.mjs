// Hover and press sounds (2026-12-08): which element, if any, makes a sound.
import { test } from "node:test";
import assert from "node:assert/strict";

import { hoverTarget, pressTarget } from "../src/lib/uiSound.js";

// A tiny stand-in for the DOM: each node knows its tag, attributes and parent,
// and closest() walks up the way the browser's does for the selectors we use.
function node(tag, attrs = {}, parent = null) {
  const n = {
    tag,
    attrs,
    parent,
    disabled: Boolean(attrs.disabled),
    getAttribute: (k) => (k in attrs ? String(attrs[k]) : null),
    closest(selector) {
      for (let cur = n; cur; cur = cur.parent) if (matches(cur, selector)) return cur;
      return null;
    },
  };
  return n;
}
function matches(n, selector) {
  return selector.split(",").some((raw) => {
    const s = raw.trim();
    const attr = s.match(/^([a-z]*)\[([a-z-]+)(?:="([^"]*)")?\]$/);
    if (attr) {
      const [, tag, key, value] = attr;
      if (tag && tag !== n.tag) return false;
      if (!(key in n.attrs)) return false;
      return value === undefined || String(n.attrs[key]) === value;
    }
    return s === n.tag;
  });
}

test("a press on a button, or on the icon inside it, clicks", () => {
  const btn = node("button");
  const icon = node("svg", {}, btn);
  assert.equal(pressTarget(btn), btn);
  assert.equal(pressTarget(icon), btn);
});

test("links, switches and closet cards count as tappable; plain text does not", () => {
  assert.ok(pressTarget(node("a", { href: "/wardrobe" })));
  assert.ok(pressTarget(node("button", { role: "switch" })));
  assert.ok(pressTarget(node("div", { role: "button" })));
  assert.equal(pressTarget(node("p")), null);
  assert.equal(pressTarget(node("a")), null, "an <a> without href goes nowhere");
  assert.equal(pressTarget(null), null);
});

test("disabled controls stay silent", () => {
  assert.equal(pressTarget(node("button", { disabled: true })), null);
  assert.equal(pressTarget(node("div", { role: "button", "aria-disabled": "true" })), null);
  assert.equal(hoverTarget(node("button", { disabled: true }), "mouse", null), null);
});

test("a control with its own sound skips the press click, but still ticks on hover", () => {
  const wear = node("button", { "data-sound": "own" });
  const label = node("span", {}, wear);
  assert.equal(pressTarget(wear), null);
  assert.equal(pressTarget(label), null);
  assert.equal(hoverTarget(wear, "mouse", null), wear);
});

test("only a mouse hovers: touch and pen never tick", () => {
  const btn = node("button");
  assert.equal(hoverTarget(btn, "mouse", null), btn);
  assert.equal(hoverTarget(btn, "touch", null), null);
  assert.equal(hoverTarget(btn, "pen", null), null);
});

test("moving within the same control is not a new hover", () => {
  const tab = node("a", { href: "/roulette" });
  const label = node("span", {}, tab);
  assert.equal(hoverTarget(label, "mouse", tab), null);
  assert.equal(hoverTarget(tab, "mouse", node("a", { href: "/wardrobe" })), tab);
});
