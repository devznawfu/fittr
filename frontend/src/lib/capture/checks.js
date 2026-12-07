/**
 * Guided capture, checks 1-5 (CLAUDE.md section 10.2), as pure functions on
 * RGBA frames ({data, width, height}, like canvas ImageData). No DOM, so they
 * run under `node --test` and in the browser alike. Check 6 (right type) is the
 * server's /api/capture/check.
 *
 * Numbers the spec gives (light 70-200 and < 5% clipped, ring-vs-inner
 * distance > 40, fill 60-90%, IoU >= 0.6, 500 ms steady, 800 ms all green) are
 * used as written. The rest are ours, chosen on synthetic frames, and kept here
 * in one place so they can be tuned.
 */

import { outlineBox, rasterizeOutline, scaleOutline } from "./outlines.js";

export const ANALYSIS_WIDTH = 160;
export const ANALYSIS_HEIGHT = 213;

export const THRESHOLDS = {
  lumaMin: 70,
  lumaMax: 200,
  clipLow: 5,
  clipHigh: 250,
  clipMaxFraction: 0.05,
  steadyDiff: 6, // mean absolute luma change per frame (0-255)
  steadyHoldMs: 500,
  ringGrow: 0.06, // the ring starts this far (fraction of the frame) outside the outline's box
  edgeMagnitude: 60, // Sobel magnitude that counts as an edge
  edgeDensityMax: 0.08, // fraction of ring pixels that may be edges
  ringInnerDistanceMin: 40, // RGB distance between ring median and inner median
  coreScale: 0.5, // "inner" = the outline's central core, so a too-small garment still counts
  foregroundDistance: 40, // RGB distance from the ring median that counts as garment
  borderPx: 2,
  borderForegroundMax: 0.005,
  fillMin: 0.6,
  fillMax: 0.9,
  iouMin: 0.6,
  allGreenHoldMs: 800,
};

export const CHECKS = [
  { key: "light", label: "Good light" },
  { key: "steady", label: "Steady" },
  { key: "background", label: "Plain background" },
  { key: "in_frame", label: "All in frame" },
  { key: "fills", label: "Fills outline" },
  { key: "type", label: "Right type" },
];

/** Rec. 601 luma per pixel. */
export function toLuma({ data, width, height }) {
  const luma = new Float32Array(width * height);
  for (let i = 0, p = 0; p < luma.length; i += 4, p++) {
    luma[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return luma;
}

/** Check 1: mean luma in range and few clipped pixels. */
export function checkLight(luma, t = THRESHOLDS) {
  let sum = 0;
  let clipped = 0;
  for (let i = 0; i < luma.length; i++) {
    sum += luma[i];
    if (luma[i] <= t.clipLow || luma[i] >= t.clipHigh) clipped++;
  }
  const mean = sum / luma.length;
  const clippedFraction = clipped / luma.length;
  let reason = null;
  if (mean < t.lumaMin) reason = "dark";
  else if (mean > t.lumaMax) reason = "bright";
  else if (clippedFraction >= t.clipMaxFraction) reason = "clipped";
  return { pass: reason === null, mean, clippedFraction, reason };
}

export function meanAbsDiff(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Check 2: frame difference below the threshold, held for 500 ms. */
export function createSteadyTracker(t = THRESHOLDS) {
  let prev = null;
  let stillSince = null;
  return {
    update(luma, now) {
      const diff = meanAbsDiff(prev, luma);
      prev = luma;
      if (diff < t.steadyDiff) {
        if (stillSince === null) stillSince = now;
      } else {
        stillSince = null;
      }
      return { pass: stillSince !== null && now - stillSince >= t.steadyHoldMs, diff };
    },
    reset() {
      prev = null;
      stillSince = null;
    },
  };
}

/** The border ring: pixels outside the outline's box grown by `grow`. */
export function ringMask(width, height, box, grow = THRESHOLDS.ringGrow) {
  const x0 = (box.x0 - grow) * width;
  const x1 = (box.x1 + grow) * width;
  const y0 = (box.y0 - grow) * height;
  const y1 = (box.y1 + grow) * height;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (cx < x0 || cx > x1 || cy < y0 || cy > y1) mask[y * width + x] = 1;
    }
  }
  return mask;
}

/** Fraction of masked pixels whose Sobel gradient magnitude exceeds the threshold. */
export function edgeDensity(luma, width, height, mask, t = THRESHOLDS) {
  let edges = 0;
  let total = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (!mask[i]) continue;
      total++;
      const tl = luma[i - width - 1], tc = luma[i - width], tr = luma[i - width + 1];
      const ml = luma[i - 1], mr = luma[i + 1];
      const bl = luma[i + width - 1], bc = luma[i + width], br = luma[i + width + 1];
      const gx = tr + 2 * mr + br - tl - 2 * ml - bl;
      const gy = bl + 2 * bc + br - tl - 2 * tc - tr;
      if (Math.hypot(gx, gy) > t.edgeMagnitude) edges++;
    }
  }
  return total ? edges / total : 1;
}

/** Per-channel median RGB of the masked pixels (256-bin histograms). */
export function medianRGB({ data }, mask) {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let count = 0;
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    if (!mask[p]) continue;
    hist[0][data[i]]++;
    hist[1][data[i + 1]]++;
    hist[2][data[i + 2]]++;
    count++;
  }
  if (!count) return null;
  return hist.map((h) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += h[v];
      if (acc * 2 >= count) return v;
    }
    return 255;
  });
}

export function rgbDistance(a, b) {
  if (!a || !b) return 0;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Masks for one capture type at the analysis size: the outline, its central
 * core (the "inner" region of check 3) and the border ring.
 */
export function buildContext(polygons, width = ANALYSIS_WIDTH, height = ANALYSIS_HEIGHT, t = THRESHOLDS) {
  return {
    outlineMask: rasterizeOutline(polygons, width, height),
    // each polygon shrinks about its own center (socks are two shapes)
    coreMask: rasterizeOutline(polygons.flatMap((poly) => scaleOutline([poly], t.coreScale)), width, height),
    ring: ringMask(width, height, outlineBox(polygons), t.ringGrow),
  };
}

/**
 * Check 3: a calm ring that differs in color from the inside. "Inside" is the
 * outline's central core: the whole outline would be mostly sheet whenever the
 * garment is still too small, and then the hint would say "background" when
 * the real problem is "move closer".
 */
export function checkBackground(frame, luma, coreMask, ring, t = THRESHOLDS) {
  const density = edgeDensity(luma, frame.width, frame.height, ring, t);
  const ringMedian = medianRGB(frame, ring);
  const innerMedian = medianRGB(frame, coreMask);
  const distance = rgbDistance(ringMedian, innerMedian);
  let reason = null;
  if (density >= t.edgeDensityMax) reason = "busy";
  else if (distance <= t.ringInnerDistanceMin) reason = "low_contrast";
  return { pass: reason === null, edgeDensity: density, distance, ringMedian, reason };
}

/** Garment pixels: far enough in color from the background (ring) median. */
export function foregroundMask({ data, width, height }, ringMedian, t = THRESHOLDS) {
  const fg = new Uint8Array(width * height);
  const limit = t.foregroundDistance * t.foregroundDistance;
  for (let p = 0, i = 0; p < fg.length; p++, i += 4) {
    const dr = data[i] - ringMedian[0];
    const dg = data[i + 1] - ringMedian[1];
    const db = data[i + 2] - ringMedian[2];
    if (dr * dr + dg * dg + db * db > limit) fg[p] = 1;
  }
  return fg;
}

/** Check 4: the garment doesn't touch the frame edge. */
export function checkInFrame(fg, width, height, t = THRESHOLDS) {
  let touching = 0;
  let total = 0;
  const b = t.borderPx;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= b && x < width - b && y >= b && y < height - b) continue;
      total++;
      if (fg[y * width + x]) touching++;
    }
  }
  const borderFraction = touching / total;
  return { pass: borderFraction < t.borderForegroundMax, borderFraction };
}

/** Check 5: the garment covers 60-90% of the outline and lines up with it. */
export function checkFills(fg, outlineMask, t = THRESHOLDS) {
  let inter = 0;
  let union = 0;
  let outline = 0;
  for (let i = 0; i < fg.length; i++) {
    const a = fg[i];
    const b = outlineMask[i];
    if (a && b) inter++;
    if (a || b) union++;
    if (b) outline++;
  }
  const coverage = outline ? inter / outline : 0;
  const iou = union ? inter / union : 0;
  let reason = null;
  if (coverage < t.fillMin) reason = "small";
  else if (coverage > t.fillMax) reason = "big";
  else if (iou < t.iouMin) reason = "misaligned";
  return { pass: reason === null, coverage, iou, reason };
}

/**
 * Checks 1, 3, 4 and 5 on one analysis frame. Each check makes the next one
 * reliable (10.2), so 4 and 5 only pass when 3 did (the foreground mask needs a
 * plain background). Check 2 is the caller's steady tracker.
 */
export function analyzeFrame(frame, { outlineMask, coreMask, ring }, t = THRESHOLDS) {
  const luma = toLuma(frame);
  const light = checkLight(luma, t);
  const background = checkBackground(frame, luma, coreMask, ring, t);
  let inFrame = { pass: false, borderFraction: null };
  let fills = { pass: false, coverage: null, iou: null, reason: null };
  if (background.pass) {
    const fg = foregroundMask(frame, background.ringMedian, t);
    inFrame = checkInFrame(fg, frame.width, frame.height, t);
    fills = checkFills(fg, outlineMask, t);
  }
  return {
    luma,
    checks: { light: light.pass, background: background.pass, in_frame: inFrame.pass, fills: fills.pass },
    metrics: { light, background, inFrame, fills },
  };
}

/**
 * Ready to auto-capture: checks 1-5 passed and check 6 either passed or is
 * "not checked" (null: the server check is unavailable). A pending check 6
 * (undefined) waits; a failed one (false) never auto-captures.
 */
export function allGreen(checks) {
  return ["light", "steady", "background", "in_frame", "fills"].every((k) => checks[k] === true)
    && (checks.type === true || checks.type === null);
}

/** The instruction for the first failing check (section 10.2, "Hint text"). */
export function firstHint(checks, metrics, typeLabel = "garment") {
  const m = metrics || {};
  if (!checks.light) {
    const reason = m.light?.reason;
    if (reason === "bright") return "Too bright: move out of direct light";
    if (reason === "clipped") return "Avoid glare and deep shadows";
    return "Too dark: find more light";
  }
  if (!checks.steady) return "Hold the phone still";
  if (!checks.background) {
    return m.background?.reason === "busy"
      ? "Lay it on a plain sheet or floor"
      : "Use a background that contrasts with it";
  }
  if (!checks.in_frame) return "Move back: part of it is cut off";
  if (!checks.fills) {
    const reason = m.fills?.reason;
    if (reason === "big") return "Move back a little";
    if (reason === "misaligned") return "Line it up with the outline";
    return "Move closer until it fills the outline";
  }
  if (checks.type === false) return `This doesn't look like a ${typeLabel.toLowerCase()}. Check the type you picked`;
  if (checks.type === undefined) return "Checking the type...";
  return "Hold it... capturing";
}
