# Phase 7: hardening

## Why

The app is feature-complete for the defense. Before it is shown live, it has
to survive the things a demo day throws at it: a service going down, a slow
network, a busy server, a half-finished upload. And the repo has to be clean
enough that a fresh clone just works.

## What changes

- **Review and fix:** a code review of the upload path, the queue, storage,
  the engine and feedback, with a test for every bug found.
- **Failure behaviour:** Google, Open-Meteo, Redis, the worker and object
  storage each fail fast with a readable answer or a labelled fallback. No
  request hangs, and no job spins forever.
- **Limits and load:** the documented limits are all tested; a load script
  measures the live-site setup (gunicorn 1x8 + SQLite) with simulated people.
- **Demo-day tooling:** `flask preflight` / `fittr.sh preflight` checks
  everything the demo needs in one command; DEMO.md uses it.
- **Cleanup:** a fittr-only `.gitignore`, `.agents/` untracked, the nine
  finished OpenSpec changes archived, then a check from a fresh clone.

## Not in scope

New features, a trained model, or running load tests against the school server.
