# Newcomer tutorial

## Why
A new user lands on Today with no idea where to tap (Johnfranz, 2026-12-08).
An empty closet shows one line and a button; the first outfit shows reels,
a lock and two buttons with no explanation of what any of them do.

## What changes
- **Getting started checklist** on Today until it is done: 1. add a top and a
  bottom (shoes suggested), 2. get today's outfit, 3. wear it. It ticks itself
  off from data Today already loads (the closet and past outfits); only the
  next step is highlighted; "hide this" hides it early.
- **A 4-step tour** the first time an outfit with reels is on Today: the
  pieces (swipe to swap), the lock, New outfit, Wear this. Each step outlines
  the real control and shows a paper note with Next and Skip; Esc skips.
- **"Show me around again"** on Me replays the tour.

## Out of scope
- No server changes: progress is derived from existing API data, and "tour
  seen" / "checklist hidden" are browser preferences (`lib/prefs.js`), like
  °F and calm mode. A new browser shows the tour again; that is accepted.
- The landing page (a separate change).
