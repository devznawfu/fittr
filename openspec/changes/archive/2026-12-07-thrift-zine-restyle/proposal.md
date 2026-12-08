# Thrift Zine restyle (Phase 4c)

## Why
The team picked the Thrift Zine direction on 2026-12-06 (CLAUDE.md section 3,
item 5). Only the guided-capture screens used it; every other page was still
the earthy minimalist design, and outfits showed as a grid of thumbnails
instead of the head-to-toe visualizer the design is built around.

## What changes
- One shared shell for every page: paper, grain, checker strip, bottom nav
  (TODAY, CLOSET, + SNAP, MIX, YOU), and a clear signed-out card.
- The head-to-toe outfit board (real cut-outs, ordered by `outfit_items.slot`)
  on Today, Result, History, Favorites and the capsule planner.
- A score receipt on Result, from a breakdown now stored with each outfit
  (`outfits.metrics`, an additive API field).
- All 12 canvas screens built; capsule and analytics restyled with the same
  pieces. Old earthy components and tokens removed.
- Display preferences on YOU: deg F, calm mode, capture buzz.

## Out of scope
New features beyond the canvas; a real-phone pass (hardening phase).
