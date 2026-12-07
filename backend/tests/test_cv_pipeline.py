"""The CV pipeline's backend choice, fallback and honest labelling, with a fake
model object (the real models are covered by test_cv_models.py)."""
import io

import numpy as np
import pytest
from PIL import Image

from app.cv import backend as cv_backend
from app.cv.classify import Classification
from app.models.base import db
from app.models.item import Item
from app.models.job import AsyncJob
from app.services.s3_service import storage_service
from app.tasks.cv_pipeline import execute_cv_pipeline
from tests.conftest import make_user


class FakeModels:
    device = "fake"

    def __init__(self, fail=False, category="lowerwear", sub="shorts", confidence=0.9, mask=None):
        self.fail, self.result, self.mask = fail, Classification(category, sub, confidence, ["casual"]), mask

    def segment(self, rgb, box):
        if self.fail:
            raise RuntimeError("CUDA out of memory")
        if self.mask is not None:
            return self.mask(rgb)
        x0, y0, x1, y1 = box
        mask = np.zeros(rgb.shape[:2], dtype=bool)
        mask[y0:y1, x0:x1] = True
        return mask

    def embed(self, image):
        vec = np.zeros(512, dtype=np.float32)
        vec[7] = 1.0
        return vec

    def classify(self, embedding, hint=None, subcategories=None):
        if hint and hint != self.result.category:
            return Classification(hint, "pants", 0.2, ["casual"])
        return self.result


@pytest.fixture
def use_models(app):
    """Swap in a loaded model object for this test (and restore afterwards)."""
    def _use(models, mode="auto"):
        app.config["CV_BACKEND"] = mode
        cv_backend._reset_for_tests(models=models, error=None if models else "not loaded", loaded=True)
    yield _use
    cv_backend._reset_for_tests()


def flat_lay_png():
    img = Image.new("RGB", (300, 240), (235, 235, 230))
    img.paste((20, 30, 65), (80, 60, 220, 180))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def run_pipeline(app, category="auto", name="Test"):
    user = make_user()
    item = Item(user_id=user.id, name=name, category=category, color="auto", raw_image_key=f"raw/{user.id}/x.png")
    db.session.add(item)
    db.session.commit()
    storage_service.upload_file(flat_lay_png(), item.raw_image_key, content_type="image/png")
    job = AsyncJob(user_id=user.id, task_type="cv_pipeline", status="queued", item_id=item.id)
    db.session.add(job)
    db.session.commit()
    execute_cv_pipeline(job.id, item.id, app=app)
    db.session.expire_all()
    return db.session.get(Item, item.id), db.session.get(AsyncJob, job.id)


def test_models_path_tags_from_the_model(app, use_models):
    use_models(FakeModels())
    item, job = run_pipeline(app)
    assert job.status == "completed"
    assert item.cv_backend == cv_backend.MODELS
    assert (item.category, item.subcategory) == ("lowerwear", "shorts")
    assert item.color == "navy"
    assert item.needs_review is False
    assert item.weather_suitability["min_temp"] >= 20  # shorts: section 7.3 lookup (#17)
    assert item.embedding[7] == pytest.approx(1.0)
    assert job.result_data["cv_backend"] == cv_backend.MODELS
    assert job.result_data["confidence"] == pytest.approx(0.9)
    assert "heuristic" not in job.current_step


def test_low_confidence_needs_review(app, use_models):
    use_models(FakeModels(confidence=0.4))
    item, _ = run_pipeline(app)
    assert item.needs_review is True


def test_category_hint_wins_and_the_subcategory_matches_it(app, use_models):
    use_models(FakeModels(category="footwear", sub="boots"))
    item, _ = run_pipeline(app, category="lowerwear")
    assert (item.category, item.subcategory) == ("lowerwear", "pants")
    assert item.needs_review is True


def test_unreliable_sam2_mask_falls_back_to_the_plain_background_mask(app, use_models):
    use_models(FakeModels(mask=lambda rgb: np.zeros(rgb.shape[:2], dtype=bool)))
    item, job = run_pipeline(app)
    assert job.status == "completed"
    assert item.needs_review is True
    assert item.color == "navy"
    assert any("unreliable" in note for note in job.result_data["notes"])


def test_auto_falls_back_to_the_stand_in_when_the_model_errors(app, use_models):
    use_models(FakeModels(fail=True))
    item, job = run_pipeline(app)
    assert job.status == "completed"
    assert item.cv_backend == cv_backend.HEURISTIC
    assert item.needs_review is True
    assert "heuristic" in job.current_step
    assert "CUDA out of memory" in job.result_data["notes"][0]


def test_models_mode_fails_the_job_instead_of_falling_back(app, use_models):
    use_models(FakeModels(fail=True), mode="models")
    item, job = run_pipeline(app)
    assert job.status == "failed"
    assert "CUDA out of memory" in job.error_message
    assert item.cv_backend is None


def test_models_mode_without_models_fails_with_the_reason(app, use_models):
    use_models(None, mode="models")
    _, job = run_pipeline(app)
    assert job.status == "failed"
    assert "not loaded" in job.error_message


def test_stand_in_is_labelled_and_always_needs_review(app):
    item, job = run_pipeline(app)  # TestConfig: CV_BACKEND=heuristic
    assert job.status == "completed"
    assert item.cv_backend == cv_backend.HEURISTIC
    assert item.needs_review is True
    assert "SAM2" not in job.current_step or "not SAM2" in job.current_step
    assert job.result_data["confidence"] is None
    assert set(item.weather_suitability) == {"min_temp", "max_temp", "rain_safe"}


def test_stand_in_with_hint_does_not_contradict_it(app):
    item, _ = run_pipeline(app, category="footwear")
    assert (item.category, item.subcategory) == ("footwear", "shoes")


# --- backend selection -------------------------------------------------------------

def test_missing_weights_reason(tmp_path):
    reason = cv_backend.missing_reason(tmp_path)
    assert reason is not None and ("weights" in reason or "packages" in reason)


def test_status_reports_heuristic_mode():
    assert cv_backend.status({"CV_BACKEND": "heuristic", "CV_MODEL_DIR": "x"})["active"] == cv_backend.HEURISTIC


def test_auto_without_weights_falls_back(tmp_path):
    cv_backend._reset_for_tests()
    try:
        config = {"CV_BACKEND": "auto", "CV_MODEL_DIR": str(tmp_path)}
        assert cv_backend.get_models(config) is None
        status = cv_backend.status(config)
        assert status["active"] == cv_backend.HEURISTIC and status["reason"]
    finally:
        cv_backend._reset_for_tests()


def test_models_mode_without_weights_raises(tmp_path):
    cv_backend._reset_for_tests()
    try:
        with pytest.raises(cv_backend.CVUnavailable):
            cv_backend.get_models({"CV_BACKEND": "models", "CV_MODEL_DIR": str(tmp_path)})
    finally:
        cv_backend._reset_for_tests()


def test_unknown_mode_means_auto():
    assert cv_backend.configured_mode({"CV_BACKEND": "banana"}) == "auto"


def test_health_reports_the_cv_backend(client):
    body = client.get("/api/health").get_json()
    assert body["cv"]["active"] == cv_backend.HEURISTIC
