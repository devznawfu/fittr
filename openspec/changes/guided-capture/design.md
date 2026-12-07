# Design

## Modules

| File | Job |
|---|---|
| `backend/app/cv/capture.py` | The section 10.1 table (8 capture types: category, default subcategory, subcategory family, zero-shot prompt) and the pure match rule |
| `backend/app/cv/models.py` | `FashionModels.capture_probabilities(image)`: encodes the 8 prompts once at load, reuses `embed()` |
| `backend/app/cv/classify.py` | `select_label(..., subcategories=)`: restricts the subcategory to a capture type's family |
| `backend/app/cv/backend.py` | `ready_models(config)`: the loaded models or `None`, never blocks (starts a background load if none has run) |
| `backend/app/schemas/capture.py` | Pydantic: capture type, the 6-check object |
| `backend/app/api/capture.py` | `POST /api/capture/check` |
| `backend/app/api/items.py` | Upload reads `capture_type` / `capture_checks` |
| `frontend/src/lib/capture/checks.js` | Checks 1-5 as pure functions on `{data, width, height}` RGBA frames (no DOM; `node --test`) |
| `frontend/src/lib/capture/outlines.js` | The 8 outlines as polygons in normalized coordinates, + rasterizer |
| `frontend/src/lib/capture/typeCheck.js` | Check 6 client state: 1 request/s, "not checked" on 503/timeout, staleness |
| `frontend/src/lib/capture/frames.js` | The viewfinder's 3:4 crop, used for analysis frames, check-6 frames and the photo |
| `frontend/src/hooks/useGuidedCamera.js` | Camera, ~10 fps analysis loop, auto-capture, track cleanup |
| `frontend/src/components/capture/*` | Type picker, viewfinder, checklist, live guide, processing receipt (Thrift Zine) |
| `frontend/src/pages/wardrobe/upload.js` | The 3-step flow |

## Check endpoint

`POST /api/capture/check`, multipart `frame` + `type`.

Middleware order: JWT -> rate limit (2 per 1 s, per user) -> Pydantic `type`
-> frame guard -> one forward pass.

- Frame guard: present (`400 MISSING_FRAME`), <= 60 KB (`413`), real JPEG
  magic bytes (`415`), decodable and long side <= 224 px (`400 INVALID_FRAME`).
- Model: `ready_models()`. `None` -> `503 CHECK_UNAVAILABLE` with the reason
  ("the type check needs the real models; the heuristic stand-in is active" or
  "models are still loading"). The client treats 503, timeouts and errors the
  same way: check 6 gray, "not checked".
- Classification: embed the whole frame (no segmentation: < 500 ms budget), cosine
  against the 8 prompt vectors, softmax(100 x cosine) over the 8. `top_label` =
  argmax; `confidence` = the selected type's probability; `match` = top_label is
  the selected type and confidence >= 0.55.
- Response `200 {type, match, confidence, top_label}`. Nothing stored, no audit
  line (not a mutation), no image logged.

**Exception to section 11 ("never block a request thread on CV").** This is one
bounded CLIP forward pass, and section 6 requires a synchronous answer in
< 500 ms. The rule exists for the multi-second pipeline, which stays async.
Written into CLAUDE.md section 11. Measured over HTTP on 127.0.0.1 (real
models, 224 px JPEG frames of the test photos): GPU median 20-80 ms; Docker CPU
median ~55 ms, worst 233 ms. The models do one throwaway image pass at load,
because the first CUDA pass otherwise took 773 ms.

**Where the models live.** The API process needs OpenFashionCLIP for this
endpoint, so it warms the models up at start in both modes (local thread pool
and Celery). gunicorn runs 1 process x 8 threads so only one copy is loaded;
the `backend` container measured ~1.6 GB RAM with the models loaded (CPU).
Loading only CLIP in the API was considered and rejected: a second loading path
for a modest saving.

## Upload

`capture_type` in {top, jacket, pants, shorts, skirt, shoes, socks, cap}:

| capture_type | category | default subcategory | family the model may pick from |
|---|---|---|---|
| top | upperwear | top | t-shirt, shirt, polo shirt, tank top, sweater, hoodie, sweatshirt |
| jacket | outerwear | jacket | jacket, coat, denim jacket, blazer, raincoat |
| pants | lowerwear | pants | jeans, pants |
| shorts | lowerwear | shorts | shorts |
| skirt | lowerwear | skirt | skirt |
| shoes | footwear | shoes | sneakers, boots, sandals, dress shoes |
| socks | footwear | socks | socks |
| cap | accessories | cap | cap |

The default subcategory (the section 10.1 column) is what the stand-in uses; the
real model refines within the family, which is more useful (Top -> hoodie)
without ever contradicting the user's choice (Socks stays socks).

`capture_checks`: JSON object with keys `light, steady, background, in_frame,
fills, type`, each `true`, `false` or `null` (= not checked; only `type` can be
null in practice). `needs_review = true` when `capture_type` is given and
`capture_checks` is missing (gallery fallback) or any value is `false`. Bad type
or bad JSON -> `400 VALIDATION_ERROR`. Without `capture_type` the upload is
exactly as before. The item name defaults to the type's label ("Jacket").

## Browser checks (section 10.2)

Analysis canvas 160 x 213 (portrait 3:4), ~10 fps from the video element.
Outline polygons are in normalized [0,1] coordinates of that frame.

1. Light: mean luma (Rec. 601) in 70-200 and < 5% of pixels clipped (luma <= 5 or >= 250).
2. Steady: mean absolute luma difference to the previous frame < 6 (0-255),
   held for 500 ms.
3. Plain background: ring = pixels outside the outline's bounding box grown by 6%;
   Sobel edge density (|g| > 60) in the ring < 8%, and the RGB distance between the
   ring median and the inner median > 40. "Inner" is the outline's central core
   (each polygon scaled to 50% about its own center): measured over the whole
   outline, a garment that is still too small reads as "background" and the
   user gets the wrong hint instead of "move closer".
4. All in frame: foreground = pixels with RGB distance > 40 from the ring median
   (after check 3 passed); fewer than 0.5% of the outermost 2-pixel border are
   foreground.
5. Fills outline: foreground covers 60-90% of the outline area and IoU(foreground,
   outline) >= 0.6.
6. Right type: server, at most 1 request/s, frame = 224 px long side, JPEG q 0.7.

Thresholds without a number in the spec (2, 3, 4) are ours, chosen on synthetic
frames and tuned live; they live in one `THRESHOLDS` object.

Auto-capture: all six green (or 1-5 green with 6 not checked) for 800 ms ->
full-resolution frame from the video -> `compressImage` -> upload with
`capture_type` + `capture_checks`; vibrate 50 ms. The shutter button always
captures, sending the current check state.

## Failure modes

| Failure | Behaviour |
|---|---|
| Camera denied / unavailable / not HTTPS | Message + gallery picker (upload marked for review) |
| `/capture/check` 503, 429, timeout (1.5 s), network | Check 6 gray "not checked"; auto-capture needs 1-5 only |
| Models still loading in the API | 503 at once, never a blocked request |
| Leaving the screen | All media tracks stopped, intervals cleared |
