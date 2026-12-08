# Design

## Data model

| Table / column | Columns | Notes |
|---|---|---|
| `outfit_items` | `outfit_id` FK outfits, `item_id` FK items, `slot` ∈ {top, bottom, footwear, outerwear, accessory} | PK (`outfit_id`, `item_id`); index on `item_id` |
| `outfit_feedback` | `id`, `outfit_id` FK outfits, `user_id` FK users, `action` ∈ {accept, reject, worn}, `created_at` | **Unique (`outfit_id`, `action`)**: the idempotency guarantee. Index (`user_id`, `action`) |
| `user_preference_vector` | `user_id` PK FK users, `vector` vector(512), `updated_at` | No row = cold start |
| `outfits.score` | float, nullable | The winning combination's total score |
| `outfits.item_ids` | dropped | Replaced by `outfit_items` |

Category → slot: `upperwear` → top, `lowerwear` → bottom, `footwear` → footwear, `outerwear` → outerwear, `accessories` → accessory.

**Deletes.** The dev SQLite database runs without `PRAGMA foreign_keys`, so `ON DELETE CASCADE` does not fire there. Cleanup is explicit in code, the same on both databases:

- deleting an outfit removes its `outfit_items` and `outfit_feedback` (ORM relationship cascade);
- deleting an item removes its `outfit_items` rows, then dispatches a preference recompute;
- deleting a user removes all three (existing account-delete path, extended).

The Postgres foreign keys also carry `ON DELETE CASCADE` as a second line of defence.

### One-time migration (startup)

`create_all()` creates the new tables; `_add_missing_columns()` adds `outfits.score`. Then, only if the live `outfits` table still has an `item_ids` column (read with the SQLAlchemy inspector):

1. For each outfit, insert an `outfit_items` row per item ID that still exists and belongs to the same user. Slot comes from the item's category.
2. If the outfit's status is `accepted`, `rejected` or `worn`, insert one `outfit_feedback` row (`accept`, `reject`, `worn`), dated `outfits.updated_at`.
3. `ALTER TABLE outfits DROP COLUMN item_ids` (Postgres; SQLite 3.35+).

On Postgres this runs inside the existing advisory-lock transaction, so one process does it and it either fully happens or not at all. Because step 3 removes the column, it never runs twice. Preference vectors are then computed for every user who has accept/worn feedback.

### pgvector index

On Postgres, at startup: `CREATE INDEX IF NOT EXISTS items_embedding_hnsw ON items USING hnsw (embedding vector_cosine_ops)`.

An HNSW index scan returns the nearest rows across **all** users and filters afterwards, so a filtered query can come back short. Before the candidate query the engine runs `SET LOCAL hnsw.iterative_scan = strict_order` (pgvector 0.8+; skipped if the setting does not exist), which makes the index keep scanning until the `LIMIT` is filled. At wardrobe scale the planner will usually pick the `user_id` index and sort exactly instead. Either way the ranking is the same.

## Engine (`app/services/ai_engine.py`)

Input: `user_id`, `WeatherContext`, `occasion`. Output: the best combination, its score and a breakdown, or `INSUFFICIENT_ITEMS` when the user owns no top or no bottom.

### Step 1: weather filter

For each item, `weather_suitability` defaults to `{min_temp: 10, max_temp: 30, rain_safe: true}` when missing.

- **Keep** an item when `min_temp ≤ t ≤ max_temp` and (`rain_safe` or not `is_raining`).
- **Outerwear rule:** required when `t < 14` and the user owns any; excluded when `t > 26`; optional otherwise.
- **Relaxation:** if a required slot (top, bottom, footwear when owned, outerwear when required) is empty after filtering but the user owns items for it, that slot uses all of its items instead. Its name is added to `relaxed_slots` in the response, so the client and the panel can see that no item fully suits today's weather. Nothing is fudged silently.

`weather_fit` per item, 0 to 1:

- inside its range: `1.0 − 0.3 · |t − midpoint| / half_width` (best when today sits in the middle of the garment's comfort range);
- outside (relaxed slots only): `max(0, 0.7 − 0.08 · degrees outside)`;
- minus 0.35 if it is raining and the item is not `rain_safe` (relaxed slots only), floored at 0.

A combination's `weather_fit` is the mean over its pieces.

### Step 2: candidate search

Preference vector `p`:

- the stored `user_preference_vector`, else
- **cold start:** the mean of the user's item embeddings, L2-normalized (`cold_start: true` in the response), else
- none (no item has an embedding yet): every candidate gets `preference_similarity = 0.5`.

Per slot, the top **K = 8** items that passed step 1:

- **Postgres:** `SELECT id FROM items WHERE user_id = :u AND category = :c AND id = ANY(:passed) AND embedding IS NOT NULL ORDER BY embedding <=> :p LIMIT 8`.
- **SQLite (dev fallback):** the same ranking computed in Python. The result is the same set and order, so the API contract does not change.
- Items with no embedding yet fill any remaining places, newest first.
- Tiebreak: items whose `style_tags` contain the user's onboarding `style_preference` rank first among equal distances.

### Step 3: score combinations

Enumerate top × bottom × footwear (footwear omitted if the user owns none): at most 8 × 8 × 8 = 512. For each one, attach outerwear and an accessory greedily: required outerwear takes the candidate that maximizes the score; optional outerwear and the accessory are added only when they raise it.

```
score = 0.40·color_harmony + 0.30·weather_fit + 0.30·preference_similarity
        − rejected_pair_penalty − recent_penalty
```

| Term | Definition |
|---|---|
| `color_harmony` | Existing rule table (monochrome, tonal family, complementary, split-complementary, triadic, neutral balance), refactored to also return which rule matched (`color_rule`) |
| `weather_fit` | Step 1 |
| `preference_similarity` | Mean over pieces with an embedding of `(cos(e, p) + 1) / 2`; pieces without one count 0.5 |
| `rejected_pair_penalty` | For every pair of pieces that appeared together in a rejected outfit: `0.5 · 2^(−age_days / 30)`, summed, capped at 0.5 |
| `recent_penalty` | Over outfits this user generated in the last 24 h: `max(0.30 · J · 2^(−age_hours / 6))`, where `J` = shared pieces ÷ all pieces in either outfit (Jaccard). An exact repeat from a moment ago costs 0.30, a half-overlap 0.10 to 0.15 |

### Step 4: return and store

Write `outfits` (with `score`) and one `outfit_items` row per piece. Response `metrics`:

```json
{
  "score": 0.742,
  "color_harmony": 0.9, "color_rule": "tonal",
  "weather_fit": 0.86, "preference_similarity": 0.63,
  "rejected_pair_penalty": 0.0, "recent_penalty": 0.1,
  "cold_start": true, "relaxed_slots": [],
  "combinations_scored": 384
}
```

The old preferred-color, occasion and favorite boosts and the random shuffle are removed.

## Feedback (`POST /api/outfits/<id>/feedback`)

Body `{action: "accept" | "reject" | "worn", feedback_notes?}`; anything else is rejected by the validation middleware (`422 VALIDATION_ERROR`, the code every endpoint already uses for schema failures).

1. Look up the outfit by `id` **and** `user_id` (`404` otherwise).
2. Insert `outfit_feedback`. If the unique constraint fires, this (outfit, action) was already recorded: roll back and return `200` with the outfit unchanged. That covers network retries and double taps.
3. On a new row: set `outfits.status` to `accepted` / `rejected` / `worn` (latest wins). For `worn`, increment `wear_count` and set `last_worn_at` on the pieces.
4. Commit, write the audit line, and for `accept` / `worn` call `dispatch_preference_update(user_id)`.

## Preference vector (`app/tasks/preference.py`)

`recompute_preference_vector(user_id)`:

- Rows: the user's `outfit_feedback` with action accept or worn → `outfit_items` → `items` with an embedding and the same `user_id`.
- Weight per row: accept 1.0, worn 1.5 (an outfit both accepted and worn counts 2.5).
- `v = Σ w·e / Σ w`, then L2-normalized, upserted into `user_preference_vector`. No rows means the row is deleted (back to cold start).

Recomputing from the log, instead of updating a running total, means a retried or duplicated task gives the same result and deleted items drop out on their own.

**Dispatch.** The pattern in `dispatch_cv_pipeline` (Celery when `USE_CELERY`, falling back to the local thread pool; inline when `TESTING`) moves into a shared helper in `app/tasks/dispatch.py`, used by both pipelines. The Celery app includes `app.tasks.preference`. The request thread never computes the vector.

## Basis and limits

What the panel can be told, and what they should not be told. Every reference below was checked on 2026-12-06.

### Parts with published grounding

| Part | Grounding | What is ours |
|---|---|---|
| Preference vector = weighted mean of the embeddings of liked items | Rocchio relevance feedback [1] and content-based recommendation with a user-profile vector [2]. Ignoring negative feedback in the vector (reject only feeds the pair penalty) is the common positive-only Rocchio variant [3, §9.1.1] | The weights 1.0 / 1.5 |
| Ranking by cosine similarity of image embeddings | Contrastive image-text embeddings [4]; fashion-specific versions [5], [6]. OpenFashionCLIP [6] is the model we intend to run | Embeddings are a heuristic stand-in until Phase 4 |
| Older feedback counts less (exponential decay) | Time-weighted collaborative filtering [7] | The 30-day half-life |
| Penalizing recently shown outfits | Diversity-based re-ranking: Maximal Marginal Relevance [8] and topic diversification [9], which trades a little accuracy for user satisfaction. `recent_penalty` applies the same idea across time instead of within one list | The 0.30 weight, 24 h window, 6 h half-life, Jaccard overlap |
| Color harmony rules | Hue templates descending from Itten, formalized by Matsuda and used computationally in [10] | Our named-color lookup tables |

### Where the evidence is weak or points elsewhere

- **Classical harmony rules are only weakly supported by experiments.** Schloss & Palmer [11] found that judged harmony rises with hue *similarity*. O'Donovan et al. [12] fitted models to large sets of human-rated color themes and found hue templates to be weak predictors. Our table already scores monochrome and tonal sets highly, but it also rewards complementary pairs generously. Present the color rules as established design convention, not as proven.
- **Research on fashion compatibility mostly learns it from data**, for example a Bi-LSTM over Polyvore outfits [13] or type-aware embedding spaces [14]. We chose a rule-based re-ranker (CLAUDE.md section 3 item 3). It is explainable and needs no training data, but it is not the state of the art, and we should say that.

### Engineering choices with no study behind them

The 0.40 / 0.30 / 0.30 weights, the 14 °C and 26 °C cutoffs, K = 8, the pair-penalty size and cap, the 0.55 confidence threshold, and the garment temperature ranges. They are hand-set for clarity and would be tuned with real usage data. The most principled improvement that stays within "better rules, not training" is to replace the garment temperature table with clothing-insulation (clo) values from ISO 9920 [15] and ASHRAE Standard 55 [16].

**One-line answer for the panel:** "The structure is a standard content-based recommender: a Rocchio-style taste vector, time-decayed feedback and novelty re-ranking on top of embedding similarity. The weights are hand-tuned for explainability, and we'd tune them with real usage data."

### References

1. J. J. Rocchio, "Relevance Feedback in Information Retrieval," in G. Salton (ed.), *The SMART Retrieval System: Experiments in Automatic Document Processing*, Prentice-Hall, 1971, pp. 313–323.
2. M. J. Pazzani and D. Billsus, "Content-Based Recommendation Systems," in *The Adaptive Web*, LNCS 4321, Springer, 2007, pp. 325–341. doi:10.1007/978-3-540-72079-9_10
3. C. D. Manning, P. Raghavan and H. Schütze, *Introduction to Information Retrieval*, Cambridge University Press, 2008, §9.1.1 "The Rocchio algorithm." https://nlp.stanford.edu/IR-book/html/htmledition/the-rocchio71-algorithm-1.html
4. A. Radford et al., "Learning Transferable Visual Models From Natural Language Supervision," *ICML 2021*, PMLR 139, pp. 8748–8763.
5. P. J. Chia et al., "Contrastive language and vision learning of general fashion concepts" (FashionCLIP), *Scientific Reports* 12, 2022. doi:10.1038/s41598-022-23052-9
6. G. Cartella, A. Baldrati, D. Morelli, M. Cornia, M. Bertini and R. Cucchiara, "OpenFashionCLIP: Vision-and-Language Contrastive Learning with Open-Source Fashion Data," *ICIAP 2023*, LNCS 14233, pp. 245–256. arXiv:2309.05551
7. Y. Ding and X. Li, "Time Weight Collaborative Filtering," *CIKM 2005*, pp. 485–492. doi:10.1145/1099554.1099689
8. J. Carbonell and J. Goldstein, "The Use of MMR, Diversity-Based Reranking for Reordering Documents and Producing Summaries," *SIGIR 1998*, pp. 335–336. doi:10.1145/290941.291025
9. C.-N. Ziegler, S. M. McNee, J. A. Konstan and G. Lausen, "Improving Recommendation Lists Through Topic Diversification," *WWW 2005*, pp. 22–32. doi:10.1145/1060745.1060754
10. D. Cohen-Or, O. Sorkine, R. Gal, T. Leyvand and Y.-Q. Xu, "Color Harmonization," *ACM Transactions on Graphics* 25(3) (SIGGRAPH 2006), pp. 624–630.
11. K. B. Schloss and S. E. Palmer, "Aesthetic response to color combinations: preference, harmony, and similarity," *Attention, Perception, & Psychophysics* 73(2), 2011, pp. 551–571. doi:10.3758/s13414-010-0027-0
12. P. O'Donovan, A. Agarwala and A. Hertzmann, "Color Compatibility From Large Datasets," *ACM Transactions on Graphics* 30(4) (SIGGRAPH 2011), article 63.
13. X. Han, Z. Wu, Y.-G. Jiang and L. S. Davis, "Learning Fashion Compatibility with Bidirectional LSTMs," *ACM Multimedia 2017*. arXiv:1707.05691
14. M. I. Vasileva et al., "Learning Type-Aware Embeddings for Fashion Compatibility," *ECCV 2018*, pp. 390–405. arXiv:1803.09196
15. ISO 9920:2007, *Ergonomics of the thermal environment: Estimation of thermal insulation and water vapour resistance of a clothing ensemble.*
16. ANSI/ASHRAE Standard 55, *Thermal Environmental Conditions for Human Occupancy* (clothing insulation tables).

## Tests

- **Engine (unit):** weather filter keeps/drops by range and rain; relaxation fills an empty required slot and reports it; outerwear required below 14 °C, excluded above 26 °C; score formula and weights; rejected-pair penalty applied and decays; `recent_penalty` makes two consecutive rolls differ when the wardrobe allows it; cold start uses the mean embedding; no top or no bottom → `INSUFFICIENT_ITEMS`.
- **Preference vector (unit):** weighted mean and normalization; accept + worn on one outfit counts 2.5; rejects ignored; no positive feedback deletes the row; deleted items drop out.
- **API:** `/generate` writes `outfit_items` with slots and `score`; feedback with `action` works, `status` is rejected with `422`; a repeated "worn" does not double `wear_count`; feedback dispatches the async update instead of computing inline (dispatcher mocked); IDOR: user B gets `404` on user A's outfit for get and feedback.
- **Migration:** a database with old-style `item_ids` outfits ends with matching `outfit_items` and `outfit_feedback` rows and no `item_ids` column.
- **pgvector:** the Postgres candidate query is run against the Docker stack (`docker compose up`) and its order compared with the Python fallback on the same data. If Docker is not available, this is reported as not verified.
