# Phase 7: tasks

- [x] Review the upload path, queue, storage, engine and feedback; fix with tests (design.md)
- [x] Failure tests: Google (exchange + signing keys), Open-Meteo, Redis, worker, storage
- [x] Limit tests: upload size, dimensions, closet cap, per-route and per-user rate limits
- [x] Load script (`backend/scripts/loadtest.py`) and measurements on a live-site-like container
- [x] `flask preflight` and `fittr.sh preflight`; DEMO.md and DEPLOY.md use them
- [x] fittr-only `.gitignore`; `.agents/` untracked
- [x] Archive the nine finished OpenSpec changes and update every link
- [x] Fresh-clone check: clone, install, tests, production build (found: pytest in no requirements file; fixed)
- [ ] Real phone pass (team): guided camera, reels swipe, sounds and the page turn on an actual phone, on the live site (HTTPS)
- [ ] `fittr.sh preflight --email ...` on the real server once it is up
