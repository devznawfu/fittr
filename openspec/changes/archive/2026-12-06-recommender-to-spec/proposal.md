# Proposal

## Why

CLAUDE.md section 3 item 3 locks the recommendation engine as "a rule-based re-ranker on top of pgvector similarity" and section 8 gives the exact algorithm. The current engine (`app/services/ai_engine.py`) does not follow it (COLLABORATORS.md section 7, known problem #9):

- It loads every item and loops in Python. There is no pgvector query and no preference vector.
- Its score is a different formula (weather 0.30, color 0.30, pairwise embedding similarity 0.20, plus unbounded boosts for feedback, preferred color and occasion).
- It reads feedback from `outfits.status`, so only the latest action per outfit survives and there is no log.
- Outfits store their pieces as a JSON list (`outfits.item_ids`) with no slot, so the planned head-to-toe outfit stack has nothing to follow.
- `POST /api/outfits/<id>/feedback` takes `{status: "accepted"}` instead of the published `{action: "accept"}`, and is not idempotent: a retried "worn" counts the wear twice.
- Outerwear is forced below 17 °C; the spec says 14 °C.
- Variety on repeat rolls comes from `random.shuffle`, so the same inputs give different outfits and nothing in the score explains why.

## What Changes

- **New tables** (CLAUDE.md section 5): `outfit_items` (replaces `outfits.item_ids`), `outfit_feedback` (append-only log, unique per outfit and action), `user_preference_vector`. New column `outfits.score`. Existing outfits are copied into the new tables once on startup, then `outfits.item_ids` is dropped.
- **Engine rewritten to section 8**: hard weather filter → pgvector candidate search (top 8 per slot by cosine distance to the preference vector) → combination scoring `0.40·color_harmony + 0.30·weather_fit + 0.30·preference_similarity − rejected_pair_penalty − recent_penalty` → best combination with a full score breakdown.
- **New term `recent_penalty`** (team decision 2026-12-06, a change to section 8): outfits generated in the last 24 h push similar combinations down, so pressing Mix again gives the next-best outfit instead of the same one, without randomness.
- **Feedback to contract**: `{action: "accept" | "reject" | "worn"}`; a repeated (outfit, action) is a no-op; accept/worn trigger an **asynchronous** preference-vector recompute (Celery, or the local thread pool in dev). Rejects only feed the pair penalty.
- **Preference vector** is recomputed from the feedback log each time (weighted average of accepted/worn item embeddings: accept 1.0, worn 1.5), so it is idempotent and drops deleted items. Deleting an item also triggers a recompute.
- **Frontend**: `submitFeedback` sends `action` (it maps the pages' `accepted` / `rejected` / `worn` to the contract in one place). Roulette stops sending `preferred_color`, which section 8 does not score (the page holds that state but has no control for it).
- **Docs**: CLAUDE.md sections 5 and 8; COLLABORATORS.md problem #9, roadmap, progress log; a "Basis and limits" section in `design.md` with verified references for the defense.

## Out of scope

- Real CV embeddings (Phase 4). Until then `preference_similarity` runs on the heuristic stand-in embeddings. The machinery is real; the vectors it compares are not yet meaningful. The defense must say so.
- A trained ranking model (excluded by CLAUDE.md section 3 item 3).
- Scoring by occasion. Occasion is still stored on the outfit and names it, but section 8 has no occasion term.
- `items.status` (processing / ready / failed). The engine uses every item the user owns, as today.
- Replacing the garment temperature table with clothing-insulation (clo) values. Noted in `design.md` as the most principled next rule improvement.
- The score-breakdown receipt UI (Phase 4c restyle). This change returns the breakdown; it does not draw it.

## Impact

- **API contract:**
  - `POST /api/outfits/generate` adds `score` and a fuller `metrics` object; each item in `outfit.items` gains `slot`. `item_ids` is still returned (now built from `outfit_items`). `preferred_color` / `preferred_category` in the body are ignored.
  - `POST /api/outfits/<id>/feedback` body changes from `{status}` to `{action}` (renamed field, frontend updated in the same PR). `feedback_notes` stays optional.
  - `outfits.status` values are unchanged (`generated`, `accepted`, `rejected`, `worn`), so history and analytics keep working.
- **Database:** three new tables, one new column, one dropped column (after its data is copied). Postgres also gets an HNSW index on `items.embedding`.
- **Celery:** a second task module (`app.tasks.preference`).
- **CLAUDE.md** section 8 gains the `recent_penalty` term; section 5 marks the new tables as built.
