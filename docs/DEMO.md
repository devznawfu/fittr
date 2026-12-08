# fittr: the defense demo

A script for showing fittr to the panel in about **10 minutes**: what to click,
what to say, and which course requirement each step proves. Two people make it
easier: a **driver** at the laptop and a **narrator** who talks and points.

Every step uses the real app on the real models. Nothing is mocked. If something
breaks, the table at the end says what to do and what to say honestly.

**Before you rehearse:** read [COLLABORATORS.md](../COLLABORATORS.md) sections
2–6. This script shows the four requirements; the Q&A there is how you defend them.

---

## Where to run it

| | Plan A: the live site | Plan B: the laptop |
|---|---|---|
| URL | https://fittr.dcism.org | http://localhost:3000 |
| AI models | CPU on the school server (about 2 s per garment), if they're installed there | GPU (about 0.3 s) |
| Camera | Works (the site is HTTPS) | Works (browsers allow `localhost`) |
| Needs | The school server up and fittr running on it | Both dev servers running and Wi-Fi for Google and Open-Meteo |

Use Plan A, and have Plan B **running and signed in** in a second browser window
before you start. Switching takes 10 seconds and is not a failure; say "we'll
continue on our local copy, it's the same code and the same API".

---

## The day before

- [ ] **The live site is up.** On the server: `~/fittr/deploy/dcism/fittr.sh status`
  (steps in [DEPLOY.md](DEPLOY.md)). The latest code from `main` is deployed (`fittr.sh update`).
- [ ] **The demo account is seeded** on both Plan A and Plan B:
  `flask --app run demo-seed --email DEMO@gmail.com --photos demo_photos --city "Cebu City"`
  (16 garments, 6 past outfits). Use an account the team can sign in with, not a personal one.
- [ ] **Google lets that account in.** The OAuth app is published, or the account
  is a test user. Sign out and back in once on the live site to prove it.
- [ ] **One real garment to shoot live** (a plain T-shirt works best) and a
  **plain background** for it: a bedsheet, a tabletop or a sheet of manila paper,
  in a colour different from the shirt.
- [ ] **A teammate's garment id** for the security step: a second account signs
  in, uploads one piece and copies the id from its URL (`/wardrobe/item/<id>`).
- [ ] **Rehearse it twice** with a timer, once on each plan.

## 30 minutes before

- [ ] **Run the preflight.** On the server:
  `~/fittr/deploy/dcism/fittr.sh preflight --email DEMO@gmail.com`.
  For Plan B, in `backend/` on the laptop: `flask --app run preflight --email DEMO@gmail.com --load-models`.
  It checks the site, the database, photo storage, the queue, the AI models,
  Google, the demo account, its city's live weather and a dry run of today's
  outfit, one line each:
  - `PASS`: fine.
  - `WARN`: the demo works; know what to say (for example, `AI models ... stand-in
    active` means new uploads are tagged by the stand-in: say so in step 4).
  - `FAIL`: fix it, or use Plan B.

  It ends with "Ready for the demo." when everything passes.
- [ ] Sign in on the demo laptop. Open Today once: the weather and the reels load.
- [ ] Check today's temperature in **Seoul** (or any city between 5 and 13 °C)
  on the ME page's city search. You'll switch to it in step 3.
- [ ] Laptop: charger in, notifications off, browser zoom 100%, the window
  narrowed to phone width (or DevTools device mode at 390 px). Open DevTools on
  the **Network** tab and filter by `api`.
- [ ] Sound on, at low volume. Calm mode off.
- [ ] Plan B running and signed in, in a second window.

---

## The run

Each step: **Do** (the driver), **Say** (the narrator, in your own words) and
**Proves** (the requirement to point at).

### 1. What fittr is (30 s)

**Do:** start on Today, signed in.

**Say:** "fittr is a digital wardrobe. You photograph your own clothes, and every
morning it dresses you from them, for today's weather. This is today's outfit, on a zine cover: the
weather is the cover line, and the outfit is the cover look, built from real
cut-outs of real clothes."

### 2. Sign in with Google (1 min)

**Do:** ME → **SIGN OUT →**. On the sign-in page, tap **Continue with Google →**
and pick the demo account. You land back in the app.

**Say:** "There's no password in fittr. Google owns identity. The browser only
gets redirected; our server exchanges the one-time code for Google's ID token
and checks its signature, audience, issuer, expiry and that the email is
verified, before it creates or updates the account."

**Proves:** **External API #1** (Google Identity, OAuth 2.0 / OpenID Connect).

### 3. Today: weather and the engine (2 min)

**Do:**
1. Point at the cover line (for example "30°C & PARTLY CLOUDY").
2. Tap **NEW OUTFIT**. The reels spin and stop head to toe on a new look; the score seal stamps down.
3. Tap the lock beside the shoes, then tap **CHANGE THE UNLOCKED PIECES**: the shoes stay.
4. ME → **WEATHER SPOT** → search **Seoul** → pick it → back to **TODAY**. The cover
   line is now Seoul's weather (for example "7°C & OVERCAST"), a jacket appears and
   the shorts become jeans. Switch back to **Cebu City** afterwards.

**Say:** "The weather comes from Open-Meteo, but the browser never calls it. Our
server does, turns the answer into one shape we call WeatherContext, and caches
it for 10 minutes per location. The engine reads that same object, so the
browser can't send fake weather. A spin isn't random. It filters by the
weather, takes the 8 closest pieces per slot to your taste with a vector search,
and scores every combination: 40% colour harmony, 30% weather fit, 30% your taste,
minus pairs you rejected and looks you've just seen."

**Proves:** **External API #2** (Open-Meteo, proxied) and the **internal API**
(`POST /api/outfits/generate` in the Network tab: JSON in, `201` with the outfit
and its score out).

### 4. Add: guided capture and the async pipeline (2.5 min)

**Do:**
1. Tap **ADD** → **TOP**. Allow the camera.
2. Lay the T-shirt flat on the plain background. Each check that passes turns part
   of the outline green. When all six are green, it takes the photo itself.
3. Watch the **adding to your closet** receipt print: queued → processing → done, then the
   category, colour, style and weather range.
4. In the Network tab, point at `POST /api/items` → **202**, then the repeated
   `GET /api/items/jobs/...`.

**Say:** "The camera is validation at the source. Five checks run in the browser
on a small copy of each frame: light, steady, plain background, nothing cut off,
fills the outline. The sixth asks our server whether it's really a top. Bad photos
are stopped before they're loaded, the Extract step of our ETL. The upload
returns 202 Accepted straight away with a job id. The API puts a message on a
queue, and a separate worker runs SAM2 to cut the garment out and OpenFashionCLIP
to name it and turn it into a 512-number vector. The API and the worker never
call each other; the queue sits between them. That's our message-oriented
middleware."

**Proves:** **Middleware** (the queue, async `202` + polling) and the ETL pipeline.

If the camera won't cooperate in 30 seconds, tap **Shoot anyway** (or
**Choose from gallery**) and say: "It never blocks the user. It just marks the
piece for review."

### 5. Closet: the AI shows its doubts (1 min)

**Do:** tap **CLOSET**. Point at the new piece, then a **CHECK ME?** sticker. Open
it: "fittr wasn't sure about this one". Point at **TAGGED BY**: "SAM2 cut-out +
OpenFashionCLIP tags". Fix the type or colour, tap **SAVE TAGS**.

**Say:** "Tagging is fully automatic. When the model is less than 55% sure of the
category, or a camera check failed, the piece gets this sticker instead of a silent
guess. The models are pretrained; we didn't train them, and every garment says
which engine tagged it."

### 6. Plan: the score receipt and feedback (1.5 min)

**Do:**
1. Tap **PLAN** → **DATE NIGHT** → **MAKE MY OUTFIT →**.
2. Scroll to **WHY THIS FIT**: colour harmony ×0.40, weather fit ×0.30, your taste
   ×0.30, minus rejected pairs and recently shown, and the colour rule in words.
3. Tap **Not for me**. Then open **ME** → **PAST OUTFITS →** and point at the
   stamps: YES!, WORN, NOPE.

**Say:** "Every score explains itself. The recommender is rule-based on purpose:
colour theory, the weather, and similarity to a taste vector, which is a running
average of what you kept and wore. It updates in a background task after each
tap. A 'not for me' never touches the vector; it makes that pair of pieces less
likely, and the penalty fades over a month. A retried tap counts once: feedback
is idempotent."

**Proves:** the internal API's contract (`POST /api/outfits/<id>/feedback`) and
async work through the queue.

### 7. Under the hood: the middleware chain (1.5 min)

**Do:** in the DevTools **Console** on the site:

```js
// No token: the JWT layer stops it, in our one error shape.
fetch("/api/items").then(r => r.json()).then(console.log)

// A teammate's garment, with our valid token: 404, as if it didn't exist.
fetch("/api/items/PASTE-TEAMMATE-ITEM-ID",
  { headers: { Authorization: "Bearer " + sessionStorage.fittr_access_token } })
  .then(r => r.json()).then(console.log)
```

Then open `/api/health` in a new tab.

**Say:** "Every request passes the same chain before it reaches a handler: CORS,
rate limit, JWT, request validation, the upload guard, then the error handler and
an audit log. Without a token you get 401, in the same error shape as every
other error. With a valid token but someone else's garment you get 404: a valid
login alone is never enough, every query also filters by your user id. And
health says which AI engine is running right now."

**Proves:** **Middleware** (the HTTP chain) and the internal API's error contract.

### 8. Close (30 s)

**Say:** "So: our own REST API is the hub. The browser talks only to it. It talks
to Google for identity, to Open-Meteo for weather, and through a Redis queue to
the AI worker. One internal API, two external APIs, and middleware in two senses:
the hub with its queue, and the request chain inside it."

**Do:** leave Today on screen for questions.

---

## Short on time?

Do steps **1, 3, 4, 6 and 8** (about 6 minutes). Skip sign-in (you're already
signed in; say how it works), the closet and the console.

---

## When something goes wrong

Say what happened. The panel forgives "that's down right now". It doesn't
forgive pretending.

| You see | Do | Say |
|---|---|---|
| The live site is down or very slow | Switch to Plan B | "We'll continue on our local copy: same code, same API." |
| `/api/health` says `"active": "heuristic"` | Carry on. New uploads show "the stand-in (the AI models weren't running)" on their receipt | "The models aren't loaded on this server right now, so a labelled stand-in tagged it and marked it for review. The seeded closet was tagged by the real models." Or switch to Plan B (GPU) |
| Google says "Access blocked" | Use a test-user account, or skip step 2 | "Our OAuth app only admits test users until Google reviews it." |
| The weather line says "offline: last reading from ..." | Carry on | "Open-Meteo didn't answer in 5 seconds, so we show the last reading and say how old it is. We never invent weather." |
| An outfit error says the weather is unavailable | Wait 10 seconds, tap New outfit again, or switch to Plan B | "Open-Meteo is down and we have nothing cached for this place. We'd rather say so than make up the weather." |
| The camera is blocked or black | **Choose from gallery** and pick a photo | "Without the camera it falls back to the gallery and marks the piece for review." |
| The checks never all go green | **Shoot anyway** | "The shutter always works. Failed checks just add the review sticker." |
| "Too many requests" | Wait a minute | "That's our rate limiter doing its job." |
| A garment says "failed" on its receipt | Shoot it again | "The raw photo is kept, and the job says why it failed. There are no half-loaded garments." |

---

## After the demo

- Switch the demo account's city back to Cebu City if you changed it.
- To start the next rehearsal fresh: `flask --app run demo-seed ... --reset`
  (it deletes that account's garments and outfits after asking; never run it on
  an account whose photos have no other copy).
