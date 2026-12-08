# Design: feel and finish

## Automatic garment names
- `app/cv/naming.py::auto_name(color, subcategory, category)` gives
  "Navy jeans": the color (if any) + the subcategory, else the category's
  plain word. Capitalised first letter only.
- Upload: when the client sends no `name`, the row starts with the capture
  label or "New garment" (it is visible while `status = processing`).
- Load stage (`tasks/cv_pipeline.py`): if the current name is still a
  placeholder (`is_placeholder_name`), replace it with `auto_name(...)`.
- `PATCH /api/items/<id>`: if the name was the automatic name for the old
  tags and the request does not set `name`, re-derive it from the new tags.
  No new column: "automatic" means "equals what auto_name would give".
- Startup backfill (next to the existing data migrations): items with
  `status = ready` and a placeholder name get `auto_name(...)`. Idempotent;
  it never touches a name that is not a placeholder.
- Placeholders: "", "new garment", "untitled garment", and the bare
  capture-type labels (top, jacket, pants, shorts, skirt, shoes, socks, cap).

## Calmer screens
One hero per screen: Today = the cover look; Closet = the rack grid; Mix =
the selected scene; YOU = the profile header. Secondary blocks lose
`zine-panel` boxes and hard shadows and become type + dashed rules. The
3° tilt rule and contrast rules from CLAUDE.md section 3 still hold.

## Flat-lay board
`OutfitStack` lays pieces in one column at one scale (fixed px per slot
height), with negative vertical margins so each piece overlaps the one
below (top hem over the waistband, trousers over the shoes), z-order from
the bottom up so the upper piece sits on top. Captions sit in a narrow
right column aligned to each piece's centre; each caption is still a 44 px
link to the item page, and the list stays an `<ol>` for screen readers.

## The daily issue
Today renders `IssueCover`: masthead "fittr", "No. <day of year>", date,
the weather as a cover line, the flat-lay as the cover look, one cover line
per piece, the score seal. Shuffle asks the engine for the next outfit
(unchanged API) and plays the selected transition:
- **A page turn:** the old cover rotates away on its left edge (rotateY),
  the new one is under it.
- **B print run:** the new cover slides up out of a slot with a light bar
  sweeping across it.
- **C paste-up:** a blank cover, the pieces drop in one at a time with tape,
  the seal stamps last.
The variant was a display preference shown on YOU until the team picked
one: the page turn (2026-12-07). B and C and the picker were deleted.

## Motion and sound
- `lib/motion.js`: `motionLevel(prefs, reducedMotion)` -> "full" | "calm" |
  "none". Reduced motion = "none" (fades only), calm mode = "calm" (shorter,
  no rotation), else "full".
- Page enter: the shell keys `<main>` on the route and plays a 180 ms rise +
  fade (CSS only).
- `lib/sound.js`: one lazily created `AudioContext` (only after a user
  gesture), three synthesized sounds: `flick` (filtered noise burst),
  `thud` (low sine drop), `print` (short square-wave ticks). Gain at most
  0.12. Silent when the Sounds pref is off or calm mode is on, and never
  throws when Web Audio is missing.
- Pref `sound` defaults to on.

## Testing
pytest for naming (typed name kept, tags fix renames, backfill idempotent).
`npm test` for `motionLevel`, placeholder detection and the flat-lay layout
maths. `next build`. Click-through on a throwaway backend with the demo
photos, screenshots at 390 px with reduced motion on and off.
