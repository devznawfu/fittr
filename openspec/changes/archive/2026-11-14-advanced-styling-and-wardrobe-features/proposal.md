# Proposal: Advanced Styling Intelligence, Capsule Planning & Wardrobe Analytics

## Why

While Fittr currently provides baseline outfit generation and wardrobe item tracking, users seeking low-effort fashion coordination need deeper algorithmic styling intelligence, proactive trip/capsule planning, and insights into closet utilization. Enhancing the styling rules with advanced color theory and layering mechanics, paired with multi-day capsule packing and wear analytics, transforms Fittr from a static digital closet into an active personal stylist.

## What Changes

- **Advanced Color Theory & Layering Rules**: Expand outfit roulette with split-complementary, triadic, and tonal contrast rules, alongside dynamic temperature-to-layering mappings (base, mid, outer, and accessories).
- **Time-Decayed Feedback Reinforcement**: Implement exponential decay on past user rejections and accepts, allowing the recommendation engine to adapt dynamically to evolving seasonal preferences.
- **Capsule Wardrobe & Packing Assistant**: Introduce multi-day capsule formulation that generates an interchangeable minimal set of garments optimized for a multi-day forecast or trip duration.
- **Wardrobe Utilization Analytics**: Provide metrics on wear frequency, most/least worn garments, closet diversity breakdown, and underutilized piece discovery.
- **Enhanced UI Controls**: Add a dedicated Capsule Planner view, analytics dashboard chips, and fine-grained styling preference controls.

## Capabilities

### New Capabilities
- `outfit-styling`: Algorithmic outfit synthesis using advanced color harmonies, layering depth based on weather, and time-decayed feedback weighting.
- `capsule-wardrobe`: Generation of compact, interchangeable multi-day garment sets tailored to weather forecasts and trip duration.
- `wardrobe-analytics`: Tracking and surfacing closet utilization metrics, garment wear frequencies, and style diversity insights.

### Modified Capabilities
<!-- None. No existing specs in openspec/specs. -->

## Impact

- **Backend**:
  - `app/services/ai_engine.py`: Enhanced scoring routines for color theory, layering matrices, and feedback decay.
  - `app/api/outfits.py`: New endpoints for capsule generation (`POST /api/outfits/capsule`).
  - `app/api/analytics.py` (new): Endpoints for closet analytics (`GET /api/analytics/wardrobe`).
  - `app/models/outfit.py` & `app/models/item.py`: Tracking wear counts and capsule grouping associations.
- **Frontend**:
  - `src/pages/capsule/index.js` (new) or integration into `roulette`: Multi-day packing generator view.
  - `src/pages/analytics.js` (new) or dashboard integration: Closet utilization breakdown and wear metrics.
  - UI components for color harmony badges and capsule packing flatlay checklists.
- **Dependencies**: No heavy external dependencies required; utilizes existing NumPy, SQLAlchemy, and Next.js foundations.

