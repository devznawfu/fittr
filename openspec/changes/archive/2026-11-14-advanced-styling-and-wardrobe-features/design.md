# Design: Advanced Styling Intelligence, Capsule Planning & Wardrobe Analytics

## Context

Fittr currently features a decoupled Flask API gateway and Next.js frontend with an AI recommendation engine (`app/services/ai_engine.py`) that scores garment combinations using basic complementary color pairs, weather bounds, and binary feedback history. For motivation, see `proposal.md`.

This design details the technical mechanics to elevate styling sophistication, enable multi-day capsule planning, and surface closet utilization analytics while preserving low latency and zero drop shadow UI principles.

## Goals / Non-Goals

**Goals:**
- Implement advanced chromatic harmony mathematics (split-complementary, triadic, tonal contrast) in `ai_engine.py`.
- Introduce a deterministic temperature-to-layer hierarchy (base layer, mid layer, outer layer, footwear, accessories).
- Implement time-decay weighting for feedback loops using a half-life decay function.
- Create a greedy branch-and-bound capsule wardrobe optimizer for multi-day itineraries.
- Provide high-performance closet analytics aggregated via indexed relational queries.
- Build calm, minimalist UI views for Capsule Generation and Wardrobe Analytics.

**Non-Goals:**
- Training custom deep neural networks from scratch (leverages existing OpenFashionCLIP vectors).
- Integration with external luggage or travel booking providers.
- Real-time peer-to-peer social wardrobe sharing.

## Decisions

### 1. Combinatorial Capsule Optimizer Architecture
- **Decision**: Implement a bounded greedy interchangeability solver in `app/services/capsule_engine.py`.
- **Rationale**: For an N-day trip, users want the minimal number of garments that can produce N unique, stylish looks. The algorithm identifies the maximal bipartite/tripartite matching across tops, bottoms, and outerwear with the highest mutual embedding similarity and color harmony.
- **Alternatives Considered**:
  - *Brute force permutations*: Scales exponentially $O(C^N)$ and causes request timeouts on closets with 100+ items.
  - *Fixed rule lookup (e.g. always 3 tops + 2 bottoms)*: Inflexible for weather variations or varying trip lengths.

```text
+--------------------------------------------------------------------------+
|                        CAPSULE SELECTION PIPELINE                        |
+--------------------------------------------------------------------------+
|  Itinerary Weather Forecast [Day 1..N]                                   |
|                         |                                                |
|                         v                                                |
|  Filter candidate closet items by climate envelope & rain safety         |
|                         |                                                |
|                         v                                                |
|  Solve Maximum Interchangeable Subset (Max harmony / Min garment count)  |
|                         |                                                |
|                         v                                                |
|  Schedule Day-by-Day Outfit Permutations & Generate Packing Manifest     |
+--------------------------------------------------------------------------+
```

### 2. Time-Decayed Feedback Weighting
- **Decision**: Use exponential decay $W(t) = W_0 \cdot e^{-\lambda \Delta t}$ with a half-life of 30 days ($\lambda \approx 0.023$).
- **Rationale**: A user's rejection of a linen shirt in November should not permanently block that shirt in June. Recent wear and rejection signals must carry substantially higher significance than aged interactions.
- **Alternatives Considered**:
  - *Hard rolling cutoff (e.g., ignore signals older than 30 days)*: Leads to abrupt behavioral cliffs where user dislikes suddenly reappear.

### 3. Analytics Aggregation Strategy
- **Decision**: Query directly from PostgreSQL / SQLite using composite indices on `outfits(user_id, status, created_at)` and track `wear_count` and `last_worn_at` on `items`.
- **Rationale**: For personal wardrobes (< 500 items and < 5,000 outfits), single-pass SQL aggregations return in under 15ms without the overhead of external timeseries engines or Redis aggregations.
- **Alternatives Considered**:
  - *Precomputing in daily cron jobs*: Introduces staleness when a user logs an outfit wear.

### 4. UI Structure & Route Organization
- **Decision**:
  - Capsule Planner: accessible via `/capsule` and linked from the Roulette page.
  - Wardrobe Analytics: accessible via `/analytics` and embedded as summary metric tiles on `/dashboard`.
- **Rationale**: Keeps the primary navigation focused while making these high-value capabilities easily discoverable through contextual entry points.

## Risks / Trade-offs

- **[Small Closets (< 5 items)]** → *Mitigation*: The capsule solver detects when closet size is insufficient for the requested trip duration and gracefully selects all available garments with an actionable notice identifying missing layers.
- **[Weather API rate caps during multi-day forecast queries]** → *Mitigation*: The backend weather proxy caches 5-day daily forecasts per rounded coordinate grid for 2 hours in memory/Redis.
- **[Overly strict color matching rejecting valid eclectic looks]** → *Mitigation*: Neutral garments (black, white, gray, beige) act as universal wildcards that always pass harmony thresholds.

## Migration Plan

1. Add `wear_count` (integer, default 0) and `last_worn_at` (datetime, nullable) columns to `items` table via automatic schema reflection/migration.
2. Backfill existing `wear_count` from historical outfits where `status = 'worn'`.
3. Deploy enhanced `ai_engine.py` scoring functions without breaking existing endpoint contracts.
4. Expose new endpoints (`/api/outfits/capsule`, `/api/analytics/wardrobe`).
5. Deploy Next.js frontend pages and components.

