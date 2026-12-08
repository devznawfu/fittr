import { useEffect } from "react";
import { play } from "./sound.js";

// Hover and press sounds for everything tappable (team decision 2026-12-08).
// One listener for the whole page decides; lib/sound.js plays, so the usual
// rules hold: nothing before the first tap, the Sounds switch, calm mode.
//   hover  a faint tick when a mouse moves onto something tappable (never on
//          touch: phones have no hover)
//   press  a paper click the moment it is pressed (pointer, Enter or Space)
// A control with its own sound (Wear, the YES / NOPE / Worn stamps, the
// Sounds switch) carries data-sound="own" and skips the press click, so a
// click never lands on top of a thud.

export const TAPPABLE = [
  "button",
  "a[href]",
  "summary",
  "select",
  "label[for]",
  'input[type="checkbox"]',
  'input[type="radio"]',
  '[role="button"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="link"]',
].join(", ");

export const HOVER_GAP_MS = 60; // sweeping across a row of tabs: a few ticks, not a buzz

function tappable(target) {
  const el = target && typeof target.closest === "function" ? target.closest(TAPPABLE) : null;
  if (!el) return null;
  if (el.disabled || (el.getAttribute && el.getAttribute("aria-disabled") === "true")) return null;
  return el;
}

/** The element a press on `target` sounds for, or null (nothing, disabled, or it has its own sound). */
export function pressTarget(target) {
  const el = tappable(target);
  if (!el) return null;
  if (el.closest('[data-sound="own"]')) return null;
  return el;
}

/**
 * The element a hover onto `target` ticks for, or null. Only a mouse hovers;
 * moving within the same control (onto its icon or label) is not a new hover.
 */
export function hoverTarget(target, pointerType, lastHovered) {
  if (pointerType !== "mouse") return null;
  const el = tappable(target);
  if (!el || el === lastHovered) return null;
  return el;
}

/** Mounted once per page (ZineShell). */
export function useUiSounds() {
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    let lastHovered = null;
    let lastTickAt = 0;

    const onOver = (e) => {
      if (e.pointerType !== "mouse") return;
      const el = hoverTarget(e.target, e.pointerType, lastHovered);
      const now = Date.now();
      if (el && now - lastTickAt >= HOVER_GAP_MS) {
        play("hover");
        lastTickAt = now;
      }
      lastHovered = tappable(e.target);
    };
    const onDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return; // right/middle click
      if (pressTarget(e.target)) play("press");
    };
    const onKey = (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.repeat && pressTarget(e.target)) play("press");
    };

    document.addEventListener("pointerover", onOver, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerover", onOver, true);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, []);
}
