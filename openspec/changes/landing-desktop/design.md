# Design: landing page for a full window

## Layout (`pages/index.js`, `components/zine/ZineShell.js`)
- `ZineShell` gains `full`: `max-w-md` on phones, up to ~1150 px from `lg`.
  No other page changes.
- `lg` and up: a two-column grid. Left: the masthead row, "fittr", the
  tagline, the three cover lines (`P.03` snap your clothes, `P.07` today's
  outfit from the weather, `P.12` it learns what you like), the sign-in
  button (`Open today's outfit` when signed in), the Google note, the
  barcode. Right: the walkthrough in a phone frame (2px ink border, hard
  offset shadow, tape, tilted 2 degrees; 3 degrees is the cap).
- Below: "How it works", three steps in plain type with dashed rules. The
  cover stays the one hero (CLAUDE.md 3: one hero per screen).
- Below `lg`: today's single column; the walkthrough sits under the sign-in
  button without the phone frame.

## Walkthrough (`components/landing/Walkthrough.js` + one file per scene)
- Timeline in `lib/walkthrough.js` (pure, tested): `SCENES` =
  snap 0-4 s, tag 4-8 s, today 8-13 s, wear 13-16 s, each with its cover
  line; `sceneAt(ms)` and `progressIn(ms)` drive the scenes; it loops.
- Scenes reuse the app where that is simple: the real top outline
  (`lib/capture/outlines.js`), `Seal` (score, YES!) from `Stamps.js`, the
  receipt look. The reel spin is a light copy (the real `IssueReels` needs a
  signed-in closet): each reel scrolls a few cut-outs and stops head to toe.
- Each motion is <= 900 ms (CLAUDE.md 3), with holds between.
- Pause / play button on the phone (`aria-pressed`). Playback also pauses
  while the walkthrough is off screen (IntersectionObserver) or the tab is
  hidden. A cover-line click jumps to its scene and plays.
- `prefers-reduced-motion`: no playback; the four scenes show as a still
  strip of frames with their captions. Calm mode plays it, motion turned
  down (no tilt, short reel spin, no flash), as calm does everywhere else.
- No sound on the landing page. Captions are visible text in a `figure`;
  no live region (it would re-announce every 4 s).

## Images (`frontend/public/landing/`)
- `backend/scripts/landing_assets.py`: runs the demo photos through the real
  CV pipeline (SAM2 + OpenFashionCLIP) and writes the cut-outs as WebP, max
  360 px tall; plus the raw navy tee for scene 1 (max 480 px). Pieces: the
  final look (navy tee, light jeans, black canvas sneakers, navy cap) and a few for
  the reels to pass (black polo, cream graphic tee, black jeans, green
  sneakers, black cap). Budget: under 300 KB in all. The demo photos stay
  git-ignored; only the small outputs are committed.

## Checks
- `npm test` (timeline), `next build`.
- Browser at 1440, 1280 and 390 px: layout, the loop, pause / play, a
  cover-line jump, reduced motion (still strip), signed-in button; image
  weight measured.

## Revised after review (2026-12-08)

Johnfranz watched it and asked for the mechanics, not just results, and for
less empty space. Each scene now copies a real screen: scene 1 a phone
camera built from the capture parts (sprockets, dimmer, brackets, the
4-part outline, the real hint text, a mode strip, a shutter ring that fills
during the 0.8 s hold); scene 2 the processing receipt (the CV job's real
steps, then the tags and the Approved stamp); scene 3 Today's cover with
the draw (New outfit is tapped, the rows spin as reels with neighbours and
a pay line, stopping head to toe within the app's 480-880 ms). Scenes sit on
the outfit board's halftone paper, with a mustard sheet behind the phone.
The timelines (`snapState`, `tagState`, `reelPos`) are pure and tested.
Calm mode plays the walkthrough toned down; only reduced motion shows the
still strip.

