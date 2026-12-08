import React from "react";

// Every icon in the app: Streamline "Atlas Line" (free set,
// https://www.streamlinehq.com/icons/atlas-line), inlined so there are no
// image files. Paths are unchanged; the stroke is thickened from 1 to 1.75
// so it sits with the zine's 2px ink rules, and colour comes from the text.
// One exception: `history` (a clock with an arrow turning back round it) has
// no Atlas Line icon, so it is drawn here on the same 24px grid and stroke.
const PATHS = {
  // Bottom nav
  today: [
    "M1.48 2.41h21.04v4.78H1.48Z",
    "M1.48 7.2h21.04v15.3H1.48Z",
    "m6.26 0.5 0 3.83",
    "m17.74 0.5 0 3.83",
    "m12 0.5 0 3.83",
    "M11 18.67H6.26v-1L8.56 16a3.86 3.86 0 0 0 1.53 -3.07A1.92 1.92 0 0 0 8.17 11H6.26",
    "M17.74 11h-3.83v3.83h1.92a1.91 1.91 0 0 1 1.91 1.91 1.91 1.91 0 0 1 -1.91 1.91H13",
  ],
  // The nav's "Closet" tab is a hanger.
  closet: [
    "M20.76 18.68H3.24a1.74 1.74 0 0 1 -1.74 -1.74 1.76 1.76 0 0 1 1 -1.59l9.5 -4.3 9.48 4.3a1.76 1.76 0 0 1 1 1.59 1.74 1.74 0 0 1 -1.72 1.74Z",
    "M12 11.05v-0.26a2.53 2.53 0 0 1 1.13 -2 1.91 1.91 0 1 0 -3 -1.54",
  ],
  snap: [
    "m17.73 6.27 -1.91 -3.81 -7.64 0 -1.91 3.81 -4.77 0 0 15.28 21 0 0 -15.28 -4.77 0z",
    "M7.23 12.95a4.77 4.77 0 1 0 9.54 0 4.77 4.77 0 1 0 -9.54 0",
  ],
  mix: [
    "M1.5 12a10.5 10.5 0 1 0 21 0 10.5 10.5 0 1 0 -21 0",
    "m14.86 5.32 2.87 2.86 -2.87 2.86",
    "m14.86 12.96 2.87 2.86 -2.87 2.86",
    "M5.32 8.18h2A1.93 1.93 0 0 1 8.84 9l0.54 0.72 0.54 0.74",
    "m12.29 13.6 0.49 0.67 0.59 0.78a1.9 1.9 0 0 0 1.52 0.77h2.84",
    "M17.73 8.18H14.9a1.92 1.92 0 0 0 -1.53 0.82l-4.53 6.1a1.91 1.91 0 0 1 -1.53 0.77h-2",
  ],
  you: [
    "M6.27 7.25a5.73 5.73 0 1 0 11.46 0 5.73 5.73 0 1 0 -11.46 0",
    "m1.5 23.48 0.37 -2.05A10.3 10.3 0 0 1 12 13a10.3 10.3 0 0 1 10.13 8.45l0.37 2.05",
  ],

  // Past outfits (drawn for fittr): the arc runs anticlockwise from 9 o'clock
  // round to half past 10, and the arrowhead there points back in time.
  history: [
    "M2.5 12a9.5 9.5 0 1 0 2.78 -6.72",
    "M5.28 1.28v4h4",
    "M12 6.5V12l3.8 3.8",
  ],
  // A wardrobe (Atlas Line "Closet"), for the closet tile on Today.
  wardrobe: [
    "M2.43 1.5H12v20.09H2.43Z",
    "M12 1.5h4.78v15.3H12Z",
    "M16.78 1.5h4.78v15.3h-4.78Z",
    "M12 16.8h9.57v4.78H12Z",
    "m5.3 23.5 0 -1.91",
    "m18.7 23.5 0 -1.91",
    "m8.17 11.07 0 1.91",
    "m16.78 18.72 0 -1.92",
  ],
  suitcase: [
    "M4.36 9.14h15.28s2.86 0 2.86 2.86v5.73s0 2.86 -2.86 2.86H4.36s-2.86 0 -2.86 -2.86V12s0 -2.86 2.86 -2.86",
    "m6.27 20.59 0 -8.59",
    "m17.73 20.59 0 -8.59",
    "M11 3.41h2a3.82 3.82 0 0 1 3.82 3.82v1.91H7.23V7.23A3.82 3.82 0 0 1 11 3.41Z",
  ],
  thermometer: [
    "M10.16 17.5a0.92 0.92 0 1 0 1.84 0 0.92 0.92 0 1 0 -1.84 0",
    "M14.75 14.78v-9.2a3.67 3.67 0 0 0 -7.33 0v9.2a4.53 4.53 0 0 0 -0.92 2.72 4.59 4.59 0 0 0 9.17 0 4.53 4.53 0 0 0 -0.92 -2.72Z",
    "m11.08 10.17 0 6.41",
    "m14.75 6.5 2.75 0",
    "m14.75 10.17 2.75 0",
    "m14.75 13.83 2.75 0",
  ],
  leaf: [
    "M16.64 19.09a5.43 5.43 0 0 1 -4.16 2.08h-1a7.41 7.41 0 0 1 -5.07 -2.08C1 12 12 2 12 2l5 7.45a8.29 8.29 0 0 1 -0.36 9.64Z",
    "m11.97 9.3 0 13.7",
    "m8.32 14.78 3.65 3.65",
    "m14.71 12.04 -2.74 2.74",
  ],
  volume: [
    "M15.83 10a2.84 2.84 0 0 1 0 4",
    "M17.84 8a5.7 5.7 0 0 1 0 8",
    "M1.5 8.21h4.74v7.58H1.5Z",
    "m13.82 3.47 0 17.06 -1.66 0 -5.92 -4.74 0 -7.58 5.92 -4.74 1.66 0z",
  ],
  chart: [
    "m23.5 22.5 -22 0 0 -22",
    "M6.28 11.98h4.78V22.5H6.28Z",
    "M15.85 8.15h4.78V22.5h-4.78Z",
    "M11.07 3.37h4.78V22.5h-4.78Z",
  ],
  compass: [
    "M22.5 12a10.5 10.5 0 0 1 -16.35 8.72 10.32 10.32 0 0 1 -2.87 -2.87A10.5 10.5 0 0 1 17.85 3.28a10.32 10.32 0 0 1 2.87 2.87A10.47 10.47 0 0 1 22.5 12Z",
    "M17.85 3.28 19 2.09A2 2 0 0 1 21.91 5l-1.19 1.15",
    "m7.71 16.3 6.2 -2.39 2.39 -6.2 -6.21 2.38 -2.38 6.21z",
    "m10.09 10.09 3.82 3.82",
    "m12 3.41 0 1.91",
    "m12 18.68 0 1.91",
    "m20.59 12 -1.91 0",
    "m5.32 12 -1.91 0",
  ],
  exit: [
    "m11.5 22.5 -10 0 0 -19 10 -2 0 21z",
    "M11.5 3.5h4v19h-4Z",
    "m19.5 9.5 2.98 2.97 -2.98 2.98",
    "m15.5 12.5 7 0",
  ],
  trash: [
    "M16.88 22.5H7.12a1.9 1.9 0 0 1 -1.9 -1.8L4.36 5.32h15.28l-0.86 15.38a1.9 1.9 0 0 1 -1.9 1.8Z",
    "m2.45 5.32 19.1 0",
    "M10.09 1.5h3.82a1.91 1.91 0 0 1 1.91 1.91v1.91H8.18V3.41a1.91 1.91 0 0 1 1.91 -1.91Z",
    "m12 8.18 0 11.46",
    "m15.82 8.18 0 11.46",
    "m8.18 8.18 0 11.46",
  ],
};

export const ICON_NAMES = Object.keys(PATHS);

/** A line icon by name (decoration: the words next to it say what it is). */
export default function Icon({ name, size = 22 }) {
  const paths = PATHS[name];
  if (!paths) return null;
  return (
    <svg
      viewBox="-1 -1 26 26"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeMiterlimit="10"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
