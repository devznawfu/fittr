import { useEffect, useState } from "react";
import { usePrefs } from "./prefs.js";

// Motion and sound rules (CLAUDE.md section 3, item 5):
//   "full"  normal motion
//   "calm"  calm mode on YOU: shorter, no rotation or flips, no sound
//   "none"  the system asks for reduced motion: fades only
// Reduced motion always wins over the app's own switches.

export function motionLevel(prefs, reducedMotion) {
  if (reducedMotion) return "none";
  return prefs?.calm ? "calm" : "full";
}

/** Sounds play only with the Sounds switch on and calm mode off. */
export function soundOn(prefs) {
  return Boolean(prefs?.sound) && !prefs?.calm;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

/** { level, sound, fx } for the current browser and display preferences. */
export function useMotion() {
  const prefs = usePrefs();
  const reduced = useReducedMotion();
  return { level: motionLevel(prefs, reduced), sound: soundOn(prefs), fx: prefs.issueFx || "turn" };
}
