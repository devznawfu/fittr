"""items.status (CLAUDE.md section 5: processing -> ready | failed), and the
rule that only ready pieces are ever dressed: a garment still in the CV
pipeline, or one the pipeline gave up on, has no cut-out and no embedding.
A job nobody finishes (worker down, API restarted mid-job) is failed when
polled, so the camera's receipt never spins forever."""
import io
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import text

from app.models.base import db
from app.models.item import Item
from app.models.job import AsyncJob
from app.services.ai_engine import ai_engine
from app.services.capsule_engine import capsule_engine
from tests.conftest import make_item, make_user

FIXTURES = Path(__file__).parent / "fixtures" / "garments"
WEATHER = {"temperature": 22.0, "is_raining": False}


def _set_status(item, status):
    item.status = status
    db.session.commit()


def test_an_upload_is_processing_then_ready(app, client, auth_headers, monkeypatch):
    seen = {}
    import app.api.items as items_api

    def capture_then_run(job_id, item_id, app=None):
        seen["status"] = db.session.get(Item, item_id).status
        from app.tasks.cv_pipeline import dispatch_cv_pipeline
        dispatch_cv_pipeline(job_id, item_id, app)

    monkeypatch.setattr(items_api, "dispatch_cv_pipeline", capture_then_run)
    headers = {"Authorization": auth_headers["Authorization"]}
    data = {"file": (io.BytesIO((FIXTURES / "jeans.jpg").read_bytes()), "jeans.jpg")}
    resp = client.post("/api/items", headers=headers, data=data, content_type="multipart/form-data")
    assert resp.status_code == 202
    assert seen["status"] == "processing"
    body = client.get(f"/api/items/{resp.get_json()['item_id']}", headers=headers).get_json()
    assert body["item"]["status"] == "ready"


def test_a_failed_pipeline_marks_the_item_failed(app):
    from app.tasks.cv_pipeline import execute_cv_pipeline
    user = make_user()
    item = Item(user_id=user.id, name="Broken", category="upperwear", color="auto",
                raw_image_key="missing/key.png", status="processing")
    db.session.add(item)
    db.session.commit()
    job = AsyncJob(user_id=user.id, status="queued", item_id=item.id)
    db.session.add(job)
    db.session.commit()
    execute_cv_pipeline(job.id, item.id, app=app)
    db.session.expire_all()
    assert db.session.get(AsyncJob, job.id).status == "failed"
    assert db.session.get(Item, item.id).status == "failed"


def test_the_engine_only_dresses_ready_pieces(app):
    user = make_user()
    ready_top = make_item(user, "upperwear", color="navy")
    for status in ("processing", "failed"):
        _set_status(make_item(user, "upperwear", color="white"), status)
    make_item(user, "lowerwear", color="khaki")
    _set_status(make_item(user, "footwear", color="white"), "processing")

    result = ai_engine.generate_outfit(user.id, WEATHER)
    pieces = {slot: item for item, slot in result["pieces"]}
    assert pieces["top"].id == ready_top.id
    assert "footwear" not in pieces
    assert result["reels"]["top"] == [ready_top.id]


def test_no_ready_top_means_no_outfit_yet(app, client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    _set_status(make_item(user, "upperwear"), "processing")
    make_item(user, "lowerwear")
    resp = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 10.3, "lon": 123.9})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INSUFFICIENT_ITEMS"


def test_a_piece_still_processing_cant_be_locked_or_scored(app, client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    top = make_item(user, "upperwear")
    _set_status(top, "processing")
    bottom = make_item(user, "lowerwear")
    resp = client.post("/api/outfits/score", headers=auth_headers,
                       json={"items": {"top": top.id, "bottom": bottom.id}, "lat": 10.3, "lon": 123.9})
    assert resp.status_code == 400
    assert "still being processed" in resp.get_json()["error"]["message"]


def test_the_capsule_planner_skips_pieces_that_arent_ready(app):
    user = make_user()
    make_item(user, "upperwear", color="navy")
    broken = make_item(user, "upperwear", color="red")
    _set_status(broken, "failed")
    make_item(user, "lowerwear", color="khaki")
    make_item(user, "footwear", color="white")
    forecast = [{"day": d, "temperature": 22.0, "condition": "Clear", "is_raining": False} for d in (1, 2)]
    result = capsule_engine.generate_capsule(user.id, days=2, forecast=forecast)
    assert broken.id not in result["item_ids"]


def _stale_job(user, minutes_ago, status="queued"):
    item = make_item(user, "upperwear")
    _set_status(item, "processing")
    job = AsyncJob(user_id=user.id, status=status, item_id=item.id, progress=5)
    db.session.add(job)
    db.session.commit()
    old = datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)
    job.updated_at = old  # set explicitly, so onupdate leaves it alone
    db.session.commit()
    return item, job


def test_a_job_nobody_finished_fails_when_polled(app, client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    item, job = _stale_job(user, minutes_ago=16, status="processing")
    body = client.get(f"/api/items/jobs/{job.id}", headers=auth_headers).get_json()
    assert body["status"] == "failed"
    assert "photo is kept" in body["error_message"]
    assert body["item"]["status"] == "failed"


def test_a_recent_job_keeps_waiting(app, client, auth_headers):
    from app.models.user import User
    user = User.query.filter_by(email="testuser@fittr.dev").first()
    _, job = _stale_job(user, minutes_ago=2)
    assert client.get(f"/api/items/jobs/{job.id}", headers=auth_headers).get_json()["status"] == "queued"


def test_a_late_finish_still_lands(app):
    """A job failed as stale that the worker finishes after all ends ready."""
    from app.tasks.cv_pipeline import execute_cv_pipeline
    from app.services.s3_service import storage_service
    user = make_user()
    raw = (FIXTURES / "jeans.jpg").read_bytes()
    storage_service.upload_file(raw, f"raw/{user.id}/late.jpg", content_type="image/jpeg")
    item = Item(user_id=user.id, name="New Garment", category="lowerwear", color="auto",
                raw_image_key=f"raw/{user.id}/late.jpg", status="failed")
    db.session.add(item)
    db.session.commit()
    job = AsyncJob(user_id=user.id, status="failed", item_id=item.id, error_message="stale")
    db.session.add(job)
    db.session.commit()
    execute_cv_pipeline(job.id, item.id, app=app)
    db.session.expire_all()
    assert db.session.get(Item, item.id).status == "ready"
    assert db.session.get(AsyncJob, job.id).status == "completed"


def test_startup_backfill_sorts_old_rows(app):
    from app.core.migrations import backfill_item_status
    user = make_user()
    done = make_item(user, "upperwear")
    done.processed_image_key = "processed/x.png"
    broken = make_item(user, "upperwear")
    pending = make_item(user, "upperwear")
    db.session.add(AsyncJob(user_id=user.id, status="failed", item_id=broken.id))
    db.session.add(AsyncJob(user_id=user.id, status="queued", item_id=pending.id))
    db.session.commit()
    db.session.execute(text("UPDATE items SET status = NULL"))
    db.session.commit()

    with db.engine.begin() as conn:
        assert backfill_item_status(conn, app.logger) == 3
    db.session.expire_all()
    assert db.session.get(Item, done.id).status == "ready"
    assert db.session.get(Item, broken.id).status == "failed"
    assert db.session.get(Item, pending.id).status == "processing"
    with db.engine.begin() as conn:
        assert backfill_item_status(conn, app.logger) == 0  # runs once


def test_a_long_error_still_fits_the_step_column(app, monkeypatch):
    """async_jobs.current_step is String(100); Postgres refuses longer text, and
    then the failure itself could not be saved (the job stuck at processing)."""
    from app.tasks import cv_pipeline
    user = make_user()
    item = Item(user_id=user.id, name="X", category="upperwear", color="auto",
                raw_image_key="k.png", status="processing")
    db.session.add(item)
    db.session.commit()
    job = AsyncJob(user_id=user.id, status="queued", item_id=item.id)
    db.session.add(job)
    db.session.commit()
    monkeypatch.setattr(cv_pipeline.storage_service, "get_file_bytes", lambda key: (_ for _ in ()).throw(
        RuntimeError("x" * 500)))
    cv_pipeline.execute_cv_pipeline(job.id, item.id, app=app)
    db.session.expire_all()
    failed = db.session.get(AsyncJob, job.id)
    assert failed.status == "failed" and len(failed.current_step) <= 100
    assert len(failed.error_message) == len("x" * 500)
