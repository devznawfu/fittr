# Tasks

## 1. Data

- [ ] 1.1 Models: `OutfitItem`, `OutfitFeedback`, `UserPreferenceVector`; `outfits.score`; drop `Outfit.item_ids` from the model; ORM cascades on outfit delete
- [ ] 1.2 Startup migration: copy `item_ids` → `outfit_items` and status → `outfit_feedback`, drop the column, compute vectors (Postgres under the advisory lock)
- [ ] 1.3 Postgres HNSW index on `items.embedding`
- [ ] 1.4 Outfit responses: `item_ids` and items built from `outfit_items`, each item with `slot`; item delete and account delete clean up the new tables

## 2. Engine

- [ ] 2.1 Weather filter, outerwear rule (14 / 26 °C), slot relaxation, `weather_fit`
- [ ] 2.2 Preference vector or cold-start mean; per-slot top-8 candidates (pgvector query on Postgres, same ranking in Python on SQLite)
- [ ] 2.3 Combination scoring with the section 8 formula, rejected-pair penalty from `outfit_feedback`, `recent_penalty`; `color_harmony` also returns its rule
- [ ] 2.4 `/generate` stores `score` + `outfit_items` and returns the breakdown

## 3. Feedback and async update

- [ ] 3.1 Shared dispatcher (`app/tasks/dispatch.py`), used by the CV pipeline and the preference task
- [ ] 3.2 `recompute_preference_vector` + Celery task; Celery includes the module
- [ ] 3.3 Feedback endpoint: `{action}`, idempotent insert, wear count on first `worn` only, dispatch on accept / worn; item delete dispatches a recompute

## 4. Frontend

- [ ] 4.1 `submitFeedback` sends `action`; result and history pages map their buttons
- [ ] 4.2 Remove the roulette preferred-color picker and stop sending `preferred_color`

## 5. Verification and docs

- [ ] 5.1 Tests listed in `design.md`; `pytest` green; `npm run build` green
- [ ] 5.2 pgvector query checked against the Docker Postgres (or reported as not verified)
- [ ] 5.3 CLAUDE.md sections 5 and 8; COLLABORATORS.md problem #9, roadmap, progress log, Q&A note on stand-in embeddings
