import React from "react";
import TodayCover from "../TodayCover";
import { LOOK } from "../../../lib/walkthrough";

// Scene 4, wear it: the same Today screen, the reels at rest on the look.
// Wear this is tapped and the seal stamps again: YES!, logged (the real
// cover's accepted stamp, lib/zine.js statusStamp), and the button turns
// into See it, as on the real Today.
const AT_REST = Object.fromEntries(LOOK.map((piece) => [piece.slot, 0]));

export default function WearScene({ p }) {
  const worn = p >= 0.4;
  return (
    <TodayCover
      pos={AT_REST}
      seal={worn ? { big: "YES!", caption: "logged", land: true, size: 88 } : { big: "91", caption: "match" }}
      logged={worn}
      pressed={p >= 0.22 && p < 0.4 ? "wear" : null}
    />
  );
}
