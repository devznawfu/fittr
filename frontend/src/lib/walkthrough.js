// The landing walkthrough (openspec/changes/landing-desktop): four scenes on
// a 16 s loop, the cover line each one lights, and the images. Pure.

export const LOOP_MS = 16000;

const img = (name) => `/landing/${name}.webp`;

export const SCENES = [
  { id: "snap", from: 0, to: 4000, line: "snap", title: "Snap",
    caption: "Lay it flat. The outline turns green, and it takes the photo itself." },
  { id: "tag", from: 4000, to: 8000, line: "snap", title: "Cut out and tagged",
    caption: "The AI cuts it out and tags it: what it is, its color, its style." },
  { id: "today", from: 8000, to: 13000, line: "today", title: "Today",
    caption: "Tap New outfit: the reels spin through your own clothes and stop on a look for today's weather." },
  { id: "wear", from: 13000, to: 16000, line: "learn", title: "Wear it",
    caption: "Wear what you like. It learns your taste." },
];

export const COVER_LINES = [
  { id: "snap", page: "P.03", text: "Snap your clothes", scene: "snap" },
  { id: "today", page: "P.07", text: "Today's outfit, from the weather", scene: "today" },
  { id: "learn", page: "P.12", text: "It learns what you like", scene: "wear" },
];

export const PHOTO = img("navy-tee-photo");
// The photo's own backdrop (measured: rgb 234 234 234), filling the viewfinder
// around it, so a zoom or shift reads as the phone moving, not the picture.
export const PHOTO_BG = "#EAEAEA";

// Head to toe, as a flat-lay like Today's: `share` is the piece's part of the
// look's height (so it fits any screen), `tuck` (px) pulls it up under the
// piece above (the tee's hem over the waistband, the jeans' hem over the shoes).
export const LOOK = [
  { slot: "cap", src: img("navy-cap"), share: 0.12, tuck: 0 },
  { slot: "top", src: img("navy-tee"), share: 0.31, tuck: 2 },
  { slot: "bottom", src: img("light-jeans"), share: 0.45, tuck: 12 },
  { slot: "shoes", src: img("black-canvas"), share: 0.12, tuck: 8 },
];

// Each reel: the look's piece first, then the other pieces it spins past
// (the demo closet, all real cut-outs).
export const REELS = {
  cap: [img("navy-cap"), img("black-cap")],
  top: [img("navy-tee"), img("black-polo"), img("cream-graphic-tee")],
  bottom: [img("light-jeans"), img("black-jeans")],
  shoes: [img("black-canvas"), img("green-sneakers")],
};

// The navy tee's real tags (printed by backend/scripts/landing_assets.py;
// the weather range is app/cv/weather_lookup.py's for a t-shirt).
export const TAGS = [
  ["Type", "t-shirt"],
  ["Color", "navy"],
  ["Style", "minimalist, casual"],
  ["Weather", "18–40 °C"],
];

export function wrap(ms) {
  return ((ms % LOOP_MS) + LOOP_MS) % LOOP_MS;
}

export function sceneAt(ms) {
  const t = wrap(ms);
  return SCENES.find((s) => t >= s.from && t < s.to) || SCENES[0];
}

/** 0..1 through the scene that is on at ms. */
export function progressIn(ms) {
  const t = wrap(ms);
  const s = sceneAt(t);
  return Math.min(1, Math.max(0, (t - s.from) / (s.to - s.from)));
}

export function startOf(sceneId) {
  const s = SCENES.find((x) => x.id === sceneId);
  return s ? s.from : 0;
}

/** How many of the marks (fractions of a scene) p has passed. */
export function stage(p, marks) {
  return marks.filter((m) => p >= m).length;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - (1 - x) ** 3;

// Scene 1, the guided camera (CLAUDE.md 10.2): the six checks pass in order
// and the hint is always the first failing check's real text
// (lib/capture/checks.js firstHint). It starts too close and off-centre, so
// "move back" and "line it up" are what it asks; once all six are green it
// holds for 0.8 s (0.2 of the scene) and shoots.
const SNAP_MARKS = [0.12, 0.24, 0.34, 0.44, 0.54, 0.62];
const SNAP_HINTS = [
  "Too dark: find more light",
  "Hold the phone still",
  "Use a background that contrasts with it",
  "Move back: part of it is cut off",
  "Line it up with the outline",
  "Checking the type...",
  "Hold it... capturing",
];

/** p (0..1 through scene 1) -> {passed, hint, zoom, offset, shake, hold, shot}. */
export function snapState(p) {
  const passed = stage(p, SNAP_MARKS);
  return {
    passed,
    hint: SNAP_HINTS[passed],
    zoom: 1 + 0.18 * (1 - easeOut(clamp01((p - 0.34) / 0.1))), // too close, then back
    offset: 0.06 * (1 - easeOut(clamp01((p - 0.44) / 0.1))), // off-centre, then lined up
    shake: p < 0.24 ? Math.sin(p * 90) : 0, // the hand settles
    hold: clamp01((p - 0.62) / 0.2),
    shot: p >= 0.82,
  };
}

// Scene 3, the draw: a tap on New outfit at 0.6 s, then every reel spins and
// they stop head to toe, like Today's reels (lib/reels.js stopTimes: the
// first at 480 ms, the last at 880 ms; calm mode 160 / 260 ms).
const SPIN_AT = 600;

/** Reel i's position (in pieces) t ms into scene 3; 0 mod len = the look's piece. */
export function reelPos(t, i, n, len, calm = false) {
  const [first, last] = calm ? [160, 260] : [480, 880];
  const stopAt = SPIN_AT + first + (n > 1 ? (i * (last - first)) / (n - 1) : 0);
  const from = 1; // yesterday's piece
  const turns = calm ? 1 : 2;
  const distance = turns * len + (len - from);
  if (t <= SPIN_AT) return from;
  if (t >= stopAt) return from + distance;
  return from + distance * easeOut((t - SPIN_AT) / (stopAt - SPIN_AT));
}

export const SPIN = { at: SPIN_AT };

// Scene 2, the processing receipt (components/capture/ProcessingReceipt.js):
// the CV job's real steps (app/tasks/cv_pipeline.py) fill the bar; the
// background falls away once SAM2 runs; when it's filed, the tags print line
// by line and the Approved stamp lands.
const TAG_STEPS = [
  [0, 15, "Downloading raw image"],
  [0.14, 40, "Cutting out the garment (SAM2)"],
  [0.27, 60, "Extracting colors (k-means on the garment pixels)"],
  [0.38, 80, "Classifying and embedding (OpenFashionCLIP zero-shot)"],
  [0.5, 100, "Garment analysis completed"],
];

/** p (0..1 through scene 2) -> {step, progress, cut, done, tags, stamp}. */
export function tagState(p) {
  const [, progress, step] = TAG_STEPS.filter(([at]) => p >= at).at(-1);
  return {
    step,
    progress,
    cut: p >= 0.22,
    done: p >= 0.5,
    tags: stage(p, [0.54, 0.59, 0.64, 0.69]),
    stamp: p >= 0.75, // up for the last second of the scene
  };
}
