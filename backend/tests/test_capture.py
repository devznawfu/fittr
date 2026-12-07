"""POST /api/capture/check (CLAUDE.md sections 6 and 10.2, check 6), with a fake
model object. The real model is covered by test_cv_models.py (marked `models`)."""
import io
import threading

import numpy as np
import pytest
from PIL import Image

from app.cv import backend as cv_backend
from app.cv.capture import CAPTURE_TYPES


class FakeCaptureModels:
    device = "fake"

    def __init__(self, winner="jacket", p=0.8):
        self.winner, self.p, self.calls = winner, p, 0

    def capture_probabilities(self, image):
        self.calls += 1
        assert image.mode == "RGB"
        keys = list(CAPTURE_TYPES)
        probs = np.full(len(keys), (1 - self.p) / (len(keys) - 1))
        probs[keys.index(self.winner)] = self.p
        return probs


@pytest.fixture
def use_models(app):
    def _use(models, mode="auto"):
        app.config["CV_BACKEND"] = mode
        cv_backend._reset_for_tests(models=models, error=None if models else "not loaded", loaded=True)
    yield _use
    cv_backend._reset_for_tests()


def frame_jpeg(size=(168, 224), quality=70):
    img = Image.new("RGB", size, (230, 228, 220))
    img.paste((30, 40, 90), (40, 50, 130, 180))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def post_check(client, headers, frame=None, ctype="jacket", filename="frame.jpg"):
    data = {}
    if ctype is not None:
        data["type"] = ctype
    if frame is not None:
        data["frame"] = (io.BytesIO(frame), filename)
    return client.post("/api/capture/check", data=data, content_type="multipart/form-data",
                       headers={"Authorization": headers["Authorization"]})


def test_match(client, auth_headers, use_models):
    models = FakeCaptureModels("jacket", 0.8)
    use_models(models)
    res = post_check(client, auth_headers, frame_jpeg(), "jacket")
    assert res.status_code == 200
    assert res.get_json() == {"type": "jacket", "match": True, "confidence": 0.8, "top_label": "jacket"}
    assert models.calls == 1


def test_wrong_type_is_not_a_match(client, auth_headers, use_models):
    use_models(FakeCaptureModels("shoes", 0.9))
    body = post_check(client, auth_headers, frame_jpeg(), "top").get_json()
    assert body["match"] is False and body["top_label"] == "shoes" and body["confidence"] < 0.1


def test_needs_a_login(client):
    res = client.post("/api/capture/check", data={"type": "top"}, content_type="multipart/form-data")
    assert res.status_code == 401


def test_unknown_type_is_rejected(client, auth_headers, use_models):
    use_models(FakeCaptureModels())
    res = post_check(client, auth_headers, frame_jpeg(), "dress")
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "VALIDATION_ERROR"


def test_missing_frame(client, auth_headers, use_models):
    use_models(FakeCaptureModels())
    res = post_check(client, auth_headers, None, "top")
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "MISSING_FRAME"


def test_frame_over_60_kb_is_413(client, auth_headers, use_models):
    use_models(FakeCaptureModels())
    noisy = Image.fromarray(np.random.default_rng(0).integers(0, 255, (224, 224, 3), dtype=np.uint8))
    buf = io.BytesIO()
    noisy.save(buf, format="JPEG", quality=100)
    big = buf.getvalue() + b"\0" * 61_000  # make sure, whatever the encoder does
    assert len(big) > 60 * 1024
    assert post_check(client, auth_headers, big, "top").status_code == 413


def test_png_frame_is_415(client, auth_headers, use_models):
    use_models(FakeCaptureModels())
    buf = io.BytesIO()
    Image.new("RGB", (100, 120), (200, 200, 200)).save(buf, format="PNG")
    assert post_check(client, auth_headers, buf.getvalue(), "top", "f.png").status_code == 415


def test_frame_larger_than_224_is_rejected(client, auth_headers, use_models):
    use_models(FakeCaptureModels())
    res = post_check(client, auth_headers, frame_jpeg(size=(300, 400)), "top")
    assert res.status_code == 400
    assert res.get_json()["error"]["code"] == "INVALID_FRAME"


def test_garbage_with_jpeg_magic_is_rejected(client, auth_headers, use_models):
    use_models(FakeCaptureModels())
    res = post_check(client, auth_headers, b"\xff\xd8\xff" + b"not really a jpeg" * 10, "top")
    assert res.status_code == 400


def test_stand_in_active_is_503_not_a_guess(client, auth_headers):
    # TestConfig: CV_BACKEND=heuristic
    res = post_check(client, auth_headers, frame_jpeg(), "top")
    assert res.status_code == 503
    err = res.get_json()["error"]
    assert err["code"] == "CHECK_UNAVAILABLE"
    assert "stand-in" in err["message"]


def test_models_still_loading_is_503_immediately(client, auth_headers, app, monkeypatch):
    app.config["CV_BACKEND"] = "auto"
    cv_backend._reset_for_tests()
    started = threading.Event()
    release = threading.Event()

    def slow_load(config):
        started.set()
        release.wait(5)

    monkeypatch.setattr(cv_backend, "warm_up", slow_load)
    try:
        res = post_check(client, auth_headers, frame_jpeg(), "top")
        assert res.status_code == 503
        assert "loading" in res.get_json()["error"]["message"]
        assert started.wait(2), "a background load should have been started"
    finally:
        release.set()
        cv_backend._join_loader_for_tests()
        cv_backend._reset_for_tests()


def test_nothing_is_stored(client, auth_headers, use_models):
    from app.models.item import Item
    from app.models.job import AsyncJob
    use_models(FakeCaptureModels())
    post_check(client, auth_headers, frame_jpeg(), "jacket")
    assert Item.query.count() == 0 and AsyncJob.query.count() == 0


def test_rate_limited_to_2_per_second(client, auth_headers, use_models, app):
    use_models(FakeCaptureModels())
    app.config["TESTING"] = False
    try:
        codes = [post_check(client, auth_headers, frame_jpeg(), "jacket").status_code for _ in range(3)]
    finally:
        app.config["TESTING"] = True
    assert codes[:2] == [200, 200]
    assert codes[2] == 429


# --- ready_models ------------------------------------------------------------------

def test_ready_models_never_blocks_and_returns_loaded_models(use_models):
    models = FakeCaptureModels()
    use_models(models)
    assert cv_backend.ready_models({"CV_BACKEND": "auto"}) is models


def test_ready_models_is_none_in_heuristic_mode():
    assert cv_backend.ready_models({"CV_BACKEND": "heuristic"}) is None
