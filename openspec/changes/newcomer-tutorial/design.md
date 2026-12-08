# Design: newcomer tutorial

## Checklist (`components/zine/StartChecklist.js`, logic in `lib/tutorial.js`)
- `checklist({ items, history })` is pure: step 1 is done with a top
  (upperwear) and a bottom (lowerwear), the two slots the engine needs
  (`ai_engine.py`: `required = {"top", "bottom"}`); shoes are shown as
  suggested, not required. Failed pieces don't count. Step 2 is done when any
  outfit exists, step 3 when any outfit is accepted or worn.
- Shown under the cover on Today while a step is open and it isn't hidden.
  Plain type and dashed rules (one hero per screen: the cover stays the hero).
  The next step gets the mustard highlighter and its action: "+ Add a piece"
  for step 1; steps 2 and 3 point at the button right below.
- Done states use ✓ vs ● icons and words, never color alone.

## Tour (`components/zine/Tour.js`)
- Targets are `data-tour` attributes (`reels`, `lock`, `new`, `wear`), never
  button text. A step whose target isn't on the page is skipped.
- Starts 1 s after an outfit with reels is on Today (after the reels stop),
  if `prefs.tourDone` is false (re-read from storage at start time).
- The target is outlined by a box with a 2px ink border whose spread shadow
  dims the rest of the page (a hard spread, no blur). The note is a paper card
  with the step count, one sentence, Skip and Next (Got it on the last step).
  `role="dialog"`, focus moves to Next, Esc skips. Placed below the target, or
  above it when there's no room; it stays inside the window.
- Reduced motion: no movement between steps (the global reduced-motion rule
  already turns transitions off).
- Finishing or skipping sets `prefs.tourDone`. Me → "Show me around again"
  clears it and opens Today.
