import React from "react";
import TodayCover from "../TodayCover";
import { LOOK, REELS, SCENES, SPIN, reelPos } from "../../../lib/walkthrough";

// Scene 3, the draw: New outfit is tapped, every reel spins through the
// closet and they stop head to toe on the look, then the score seal lands.
const today = SCENES.find((s) => s.id === "today");
const MS = today.to - today.from;

export default function TodayScene({ p, calm = false }) {
  const t = p * MS;
  const pos = Object.fromEntries(
    LOOK.map((piece, i) => [piece.slot, reelPos(t, i, LOOK.length, REELS[piece.slot].length, calm)])
  );
  const pressed = t >= SPIN.at - 250 && t < SPIN.at + 120 ? "new" : null;
  return <TodayCover pos={pos} seal={p >= 0.34 ? { big: "91", caption: "match", land: true } : null} pressed={pressed} />;
}
