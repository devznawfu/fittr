/**
 * Guided-capture outlines (CLAUDE.md section 10.1): one shape per capture type,
 * as polygons in normalized [0, 1] coordinates of a portrait 3:4 frame.
 * The same polygons drive the SVG overlay and the pixel mask used by
 * checks 3-5, so what the user sees is exactly what is measured.
 *
 * Each shape is drawn a little generously: a well-placed garment covers
 * roughly 70-90% of it (check 5 wants 60-90%).
 */

export const CAPTURE_TYPES = [
  { key: "top", label: "Top", how: "Flat, front up, sleeves spread" },
  { key: "jacket", label: "Jacket", how: "Zipped or buttoned, sleeves spread" },
  { key: "pants", label: "Pants", how: "Waistband at top, legs straight" },
  { key: "shorts", label: "Shorts", how: "Waistband at top, legs flat" },
  { key: "skirt", label: "Skirt", how: "Waistband at top, hem spread" },
  { key: "shoes", label: "Shoes", how: "One shoe, side view, toe left" },
  { key: "socks", label: "Socks", how: "Pair side by side, heels out" },
  { key: "cap", label: "Cap", how: "Front view, brim toward camera" },
];

export const OUTLINES = {
  top: [[
    [0.40, 0.14], [0.50, 0.19], [0.60, 0.14], [0.74, 0.17], [0.92, 0.31], [0.83, 0.43],
    [0.74, 0.37], [0.74, 0.86], [0.26, 0.86], [0.26, 0.37], [0.17, 0.43], [0.08, 0.31], [0.26, 0.17],
  ]],
  jacket: [[
    [0.40, 0.10], [0.50, 0.13], [0.60, 0.10], [0.73, 0.13], [0.93, 0.68], [0.82, 0.72],
    [0.72, 0.36], [0.72, 0.88], [0.28, 0.88], [0.28, 0.36], [0.18, 0.72], [0.07, 0.68], [0.27, 0.13],
  ]],
  pants: [[
    [0.29, 0.07], [0.71, 0.07], [0.76, 0.93], [0.54, 0.93], [0.50, 0.38], [0.46, 0.93], [0.24, 0.93],
  ]],
  shorts: [[
    [0.23, 0.22], [0.77, 0.22], [0.82, 0.72], [0.53, 0.76], [0.50, 0.53], [0.47, 0.76], [0.18, 0.72],
  ]],
  skirt: [[
    [0.33, 0.15], [0.67, 0.15], [0.86, 0.85], [0.14, 0.85],
  ]],
  shoes: [[
    [0.08, 0.57], [0.25, 0.47], [0.60, 0.42], [0.72, 0.34], [0.90, 0.38], [0.92, 0.66], [0.08, 0.66],
  ]],
  socks: [
    [[0.11, 0.09], [0.29, 0.09], [0.29, 0.62], [0.47, 0.64], [0.47, 0.82], [0.11, 0.82]],
    [[0.71, 0.09], [0.89, 0.09], [0.89, 0.82], [0.53, 0.82], [0.53, 0.64], [0.71, 0.62]],
  ],
  cap: [[
    [0.19, 0.57], [0.23, 0.40], [0.34, 0.29], [0.50, 0.25], [0.66, 0.29], [0.77, 0.40], [0.81, 0.57],
    [0.89, 0.67], [0.70, 0.75], [0.30, 0.75], [0.11, 0.67],
  ]],
};

function insidePolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Pixel mask (1 = inside the outline) for a width x height frame. */
export function rasterizeOutline(polygons, width, height) {
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const nx = (x + 0.5) / width;
      if (polygons.some((poly) => insidePolygon(nx, ny, poly))) mask[y * width + x] = 1;
    }
  }
  return mask;
}

/** Normalized bounding box {x0, y0, x1, y1} of all polygons. */
export function outlineBox(polygons) {
  const pts = polygons.flat();
  return {
    x0: Math.min(...pts.map((p) => p[0])),
    y0: Math.min(...pts.map((p) => p[1])),
    x1: Math.max(...pts.map((p) => p[0])),
    y1: Math.max(...pts.map((p) => p[1])),
  };
}

/** The polygons scaled by s about their box center (s = 0.5: the central core). */
export function scaleOutline(polygons, s, dx = 0, dy = 0) {
  const box = outlineBox(polygons);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  return polygons.map((poly) => poly.map(([x, y]) => [cx + (x - cx) * s + dx, cy + (y - cy) * s + dy]));
}

/**
 * The outline perimeter split into 4 contiguous parts (checks 3, 4, 5, 6 each
 * turn one part green). Returns 4 arrays of SVG polyline point lists in
 * normalized coordinates; multi-polygon shapes split each polygon the same way.
 */
export function outlineParts(polygons, parts = 4) {
  const result = Array.from({ length: parts }, () => []);
  for (const poly of polygons) {
    const closed = [...poly, poly[0]];
    const n = closed.length - 1;
    for (let p = 0; p < parts; p++) {
      const start = Math.floor((p * n) / parts);
      const end = Math.floor(((p + 1) * n) / parts);
      result[p].push(closed.slice(start, end + 1));
    }
  }
  return result;
}
