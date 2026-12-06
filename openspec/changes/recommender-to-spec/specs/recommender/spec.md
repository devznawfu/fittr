# recommender

## ADDED Requirements

### Requirement: Outfits follow the section 8 algorithm
`POST /api/outfits/generate` SHALL pick the outfit by weather filter, then pgvector candidate search (top 8 per slot by cosine distance to the user's preference vector), then the score `0.40·color_harmony + 0.30·weather_fit + 0.30·preference_similarity − rejected_pair_penalty − recent_penalty`, and SHALL return that score and its breakdown.

#### Scenario: Score breakdown is returned
- **WHEN** a user with a top, a bottom and shoes generates an outfit
- **THEN** the response contains `outfit.score` and `outfit.metrics` with `color_harmony`, `color_rule`, `weather_fit`, `preference_similarity`, `rejected_pair_penalty`, `recent_penalty`, `cold_start` and `relaxed_slots`

#### Scenario: Not enough clothes
- **WHEN** the user owns no top or no bottom
- **THEN** the API responds `400 INSUFFICIENT_ITEMS`

### Requirement: Weather filters the wardrobe
Items whose temperature range excludes today's temperature, or that are not rain-safe while `is_raining` is true, SHALL be left out. Outerwear SHALL be included below 14 °C when the user owns any and left out above 26 °C. A required slot left empty by the filter SHALL fall back to all of the user's items for that slot and be listed in `relaxed_slots`.

#### Scenario: Cold day
- **WHEN** it is 10 °C and the user owns a jacket
- **THEN** the outfit includes outerwear

#### Scenario: No shoes suit the weather
- **WHEN** it is raining and every pair of shoes the user owns is not rain-safe
- **THEN** the outfit still includes shoes and `relaxed_slots` contains `footwear`

### Requirement: Repeat rolls give the next-best outfit
Outfits generated in the last 24 hours SHALL lower the score of overlapping combinations (`recent_penalty`), without randomness.

#### Scenario: Mix twice
- **WHEN** a user with at least two tops and two bottoms generates two outfits in a row
- **THEN** the second outfit is not identical to the first

### Requirement: Outfit pieces are stored with their slot
Each generated outfit SHALL store one `outfit_items` row per piece with its slot, and each item in an outfit response SHALL include `slot`.

#### Scenario: Pieces have slots
- **WHEN** an outfit with a top, bottom and shoes is generated
- **THEN** `outfit_items` holds three rows with slots `top`, `bottom` and `footwear`

### Requirement: Feedback is a log and is idempotent
`POST /api/outfits/<id>/feedback` SHALL take `{action: "accept" | "reject" | "worn"}`, append it to `outfit_feedback`, and treat a repeat of the same action on the same outfit as a no-op.

#### Scenario: Retried "worn"
- **WHEN** the client sends `worn` for the same outfit twice
- **THEN** each piece's `wear_count` goes up by exactly one and `outfit_feedback` holds one `worn` row

#### Scenario: Old body shape
- **WHEN** the client sends `{"status": "accepted"}`
- **THEN** the validation middleware rejects it with `422 VALIDATION_ERROR`

#### Scenario: Another user's outfit
- **WHEN** user B sends feedback for user A's outfit
- **THEN** the API responds `404`

### Requirement: The preference vector updates asynchronously
Accept and worn feedback SHALL trigger a background recompute of `user_preference_vector` as the normalized weighted mean of the embeddings of accepted (1.0) and worn (1.5) items. The request SHALL NOT compute it inline. Reject SHALL NOT change the vector.

#### Scenario: Accept
- **WHEN** a user accepts an outfit
- **THEN** the feedback response returns without computing the vector, and a preference update for that user is dispatched to the queue

#### Scenario: Reject
- **WHEN** a user rejects an outfit
- **THEN** no preference update is dispatched, and later outfits containing a rejected pair score lower

### Requirement: Existing outfits survive the migration
On startup, outfits stored with the old `item_ids` list SHALL be copied into `outfit_items` (and their status into `outfit_feedback`) before the column is dropped.

#### Scenario: Upgrading a dev database
- **WHEN** the app starts on a database whose `outfits` rows have `item_ids`
- **THEN** every outfit keeps its pieces and its latest feedback, and `outfits.item_ids` no longer exists
