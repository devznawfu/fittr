import React from "react";

// Bottom-nav icons: Streamline "Atlas Line" (free set,
// https://www.streamlinehq.com/icons/atlas-line), inlined so there are no
// image files. Paths are unchanged; the stroke is thickened from 1 to 1.75
// so it sits with the zine's 2px ink rules, and colour comes from the text.
const PATHS = {
  today: [
    "M1.48 2.41h21.04v4.78H1.48Z",
    "M1.48 7.2h21.04v15.3H1.48Z",
    "m6.26 0.5 0 3.83",
    "m17.74 0.5 0 3.83",
    "m12 0.5 0 3.83",
    "M11 18.67H6.26v-1L8.56 16a3.86 3.86 0 0 0 1.53 -3.07A1.92 1.92 0 0 0 8.17 11H6.26",
    "M17.74 11h-3.83v3.83h1.92a1.91 1.91 0 0 1 1.91 1.91 1.91 1.91 0 0 1 -1.91 1.91H13",
  ],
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
    "M2.45 7.23v1.91l5.73 1.91V22.5h1.91l0.91 -5.81a1 1 0 0 1 2 0l0.89 5.81h1.91V11.05l5.73 -1.91V7.23Z",
    "M9.14 4.36a2.86 2.86 0 1 0 5.72 0 2.86 2.86 0 1 0 -5.72 0",
  ],
};

export default function NavIcon({ name, size = 22 }) {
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
