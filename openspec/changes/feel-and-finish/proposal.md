# Feel and finish (Phase 6)

## Why
After Phase 4c the app worked but felt like a template (team decision
2026-12-07): garments named "New Garment" or just "Top", every block boxed
and equally loud, the outfit shown as a numbered parts list instead of a
look, and no motion or sound. The zine tropes were decoration, not a concept.

## What changes
- **Real names.** A garment uploaded without a name is named from its tags
  once the CV pipeline finishes ("Navy jeans"). Correcting the tags renames it
  while the name is still the automatic one. A typed name is never touched.
  Existing placeholder names are fixed once on startup.
- **No placeholder UI.** The native color `<select>` becomes swatch chips;
  empty and loading states get real copy.
- **Calmer screens.** One hero per screen; the rest drops to plain type and
  dashed rules.
- **The outfit as a look.** The head-to-toe board becomes a flat-lay: one
  scale, pieces overlapping like a body, captions beside instead of numbered
  rows. Order still follows `outfit_items.slot`.
- **The daily issue (signature moment).** Today is a zine cover with the
  outfit as the cover look; Shuffle goes to the next issue. Three rough
  transition variants (page turn, print run, paste-up) are selectable on YOU
  until the team picks one; the other two are then deleted.
- **Motion and sound.** Page enter transitions, a printing receipt, a landing
  stamp, and quiet Web Audio sounds made in code (no audio files). A Sounds
  switch on YOU; calm mode and `prefers-reduced-motion` turn motion down,
  calm mode mutes sound.

## Out of scope
New features, API fields, engine changes, new npm dependencies.
