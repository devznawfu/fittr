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
    caption: "Every morning it dresses you from your own clothes, for today's weather." },
  { id: "wear", from: 13000, to: 16000, line: "learn", title: "Wear it",
    caption: "Wear what you like. It learns your taste." },
];

export const COVER_LINES = [
  { id: "snap", page: "P.03", text: "Snap your clothes", scene: "snap" },
  { id: "today", page: "P.07", text: "Today's outfit, from the weather", scene: "today" },
  { id: "learn", page: "P.12", text: "It learns what you like", scene: "wear" },
];

export const PHOTO = img("navy-tee-photo");

// Heights (px) on the phone screen, head to toe.
export const LOOK = [
  { slot: "cap", src: img("navy-cap"), h: 40 },
  { slot: "top", src: img("navy-tee"), h: 112 },
  { slot: "bottom", src: img("light-jeans"), h: 150 },
  { slot: "shoes", src: img("black-canvas"), h: 36 },
];

// What each reel spins past before it stops on the look's piece.
export const REEL_EXTRAS = {
  cap: [img("black-cap")],
  top: [img("black-polo"), img("cream-graphic-tee")],
  bottom: [img("black-jeans")],
  shoes: [img("green-sneakers")],
};

// The navy tee's real tags (printed by backend/scripts/landing_assets.py).
export const TAGGED = "Navy t-shirt · top · minimalist";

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
