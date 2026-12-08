# Tasks

> **Archived 2026-12-08 (Phase 7).** Built in the initial scaffold: the capsule planner (`POST /api/outfits/capsule`, `pages/capsule`), closet stats (`GET /api/analytics/wardrobe`, `pages/analytics.js`), the extra colour rules and the time-decayed feedback, all covered by the backend tests. The boxes below were never ticked at the time.


## 1. Data Model & Backend Foundations

- [x] 1.1 Add `wear_count` and `last_worn_at` columns to `Item` model, update wear-recording logic in `POST /api/outfits/<id>/feedback`, and verify model migrations with test suite.
- [ ] 1.2 Implement exponential time-decay feedback weighting function in `app/services/ai_engine.py` and verify with unit tests in `backend/tests/test_outfits.py`.

## 2. Advanced Styling & Chromatic Harmonies

- [ ] 2.1 Expand color harmony scoring in `ai_engine.py` to evaluate split-complementary, triadic, and neutral balancing; verify with test assertions for multi-color pairings.
- [ ] 2.2 Implement multi-tier weather layering logic (base layer + mid layer + outerwear for temperature < 14°C) in `ai_engine.py` and verify cold/warm weather outfit generation tests.

## 3. Capsule Wardrobe Engine & Endpoints

- [ ] 3.1 Implement greedy bounded capsule solver in `app/services/capsule_engine.py` to produce minimal interchangeable garment sets; verify interchangeability and multi-day output tests.
- [ ] 3.2 Add `POST /api/outfits/capsule` route in `app/api/outfits.py` with Pydantic request validation schemas (`days`, `forecast`); verify API endpoint returns packing manifest and daily schedule.

## 4. Wardrobe Analytics Engine & Endpoints

- [ ] 4.1 Implement closet utilization metrics, garment wear frequency ranking, and dormant item queries in `app/services/analytics_service.py`; verify aggregation accuracy via unit tests.
- [ ] 4.2 Create `app/api/analytics.py` blueprint with `GET /api/analytics/wardrobe`, register with Flask app factory, and verify authenticated responses with test suite.

## 5. Frontend UI Components & Pages

- [ ] 5.1 Add capsule generation and wardrobe analytics client functions in `frontend/src/lib/api.js`; verify API interface types and error handling.
- [ ] 5.2 Build the Capsule Planner page at `frontend/src/pages/capsule/index.js` featuring itinerary duration slider, weather preview, and packing manifest flatlay checklist; verify Next.js route generation.
- [ ] 5.3 Build the Wardrobe Analytics page at `frontend/src/pages/analytics.js` and add summary utilization chip to `frontend/src/pages/dashboard.js`; verify layout against warm cream / terracotta / sage design tokens.

## 6. Integration Verification

- [ ] 6.1 Execute complete backend test suite (`pytest -v backend/tests`) to ensure styling, capsule, and analytics endpoints pass with 100% success.
- [ ] 6.2 Execute frontend production build (`npm run build --prefix frontend`) to verify zero compilation errors across all static and dynamic pages.

## Workflow follow-up

- Archive the change after implementation review and verification.
