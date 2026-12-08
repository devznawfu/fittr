"""Garment ingestion, Transform + Load stages (CLAUDE.md sections 7.3 and 9).

Runs in the Celery worker (or the local pool). Real models: SAM2 cut-out,
k-means colors, OpenFashionCLIP zero-shot tags + embedding, weather lookup.
When CV_BACKEND=auto and the models can't run, the labelled heuristic stand-in
does the job instead, and the item says so (cv_backend, needs_review, the job's
step text). See openspec/changes/archive/2026-12-06-real-cv-models/design.md."""
import io
import logging
from dataclasses import dataclass, field
from typing import Callable, List, Optional, Tuple

from PIL import Image

from app.cv import backend as cv_backend
from app.cv import heuristic
from app.cv.capture import CAPTURE_TYPES
from app.cv.classify import Classification
from app.cv.color import dominant_colors, nearest_palette_name
from app.cv.naming import auto_name, is_placeholder_name
from app.cv.segment import (clean_mask, coarse_foreground, cutout_png, load_rgb, mask_is_reliable, masked_pixels,
                            on_white, prompt_box)
from app.cv.weather_lookup import weather_suitability_for
from app.services.s3_service import storage_service
from app.tasks.celery_app import celery_app
from app.tasks.dispatch import dispatch, local_thread_pool  # noqa: F401 (pool re-exported)

logger = logging.getLogger("fittr.cv")

Progress = Callable[[int, str], None]


@dataclass
class Analysis:
    backend: str
    processed_png: bytes
    color: str
    secondary_color: str
    classification: Classification
    embedding: List[float]
    needs_review: bool
    device: Optional[str] = None
    notes: List[str] = field(default_factory=list)


def _colors(rgb, mask) -> Tuple[str, str]:
    dominant, secondary = dominant_colors(masked_pixels(rgb, mask))
    return nearest_palette_name(dominant), nearest_palette_name(secondary)


def analyse_with_models(models, raw_bytes: bytes, hint: Optional[str], progress: Progress,
                        capture_type: Optional[str] = None) -> Analysis:
    rgb = load_rgb(raw_bytes)
    notes = []

    progress(40, "Cutting out the garment (SAM2)")
    mask = clean_mask(models.segment(rgb, prompt_box(rgb)))
    if not mask_is_reliable(mask):
        notes.append("SAM2 mask unreliable; used the plain-background mask")
        mask = coarse_foreground(rgb)
        if not mask_is_reliable(mask):
            mask[:] = True
    processed = cutout_png(rgb, mask)

    progress(60, "Extracting colors (k-means on the garment pixels)")
    color, secondary = _colors(rgb, mask)

    progress(80, "Classifying and embedding (OpenFashionCLIP zero-shot)")
    embedding = models.embed(on_white(rgb, mask))
    family = CAPTURE_TYPES[capture_type].family if capture_type in CAPTURE_TYPES else None
    result = models.classify(embedding, hint, subcategories=family)

    return Analysis(
        backend=cv_backend.MODELS, processed_png=processed, color=color, secondary_color=secondary,
        classification=result, embedding=[round(float(x), 6) for x in embedding],
        needs_review=result.needs_review or bool(notes), device=getattr(models, "device", None), notes=notes,
    )


def analyse_with_heuristic(raw_bytes: bytes, hint: Optional[str], progress: Progress,
                           reason: Optional[str] = None, capture_type: Optional[str] = None) -> Analysis:
    rgb = load_rgb(raw_bytes)
    progress(40, "Removing background (heuristic stand-in, not SAM2)")
    mask = coarse_foreground(rgb)
    if not mask_is_reliable(mask):
        mask[:] = True
    processed = cutout_png(rgb, mask)

    progress(60, "Extracting colors (k-means on the garment pixels)")
    dominant_rgb, _ = dominant_colors(masked_pixels(rgb, mask))
    color, secondary = _colors(rgb, mask)

    progress(80, "Tagging by shape (heuristic stand-in, not OpenFashionCLIP)")
    with Image.open(io.BytesIO(processed)) as img:
        w, h = img.size
    result = heuristic.classify_by_shape(w, h, color, hint)
    if capture_type in CAPTURE_TYPES:  # the section 10.1 default (Socks -> socks)
        result.subcategory = CAPTURE_TYPES[capture_type].subcategory
    embedding = heuristic.pseudo_embedding(processed, result.category, dominant_rgb)

    return Analysis(
        backend=cv_backend.HEURISTIC, processed_png=processed, color=color, secondary_color=secondary,
        classification=result, embedding=embedding, needs_review=True,
        notes=[f"stand-in used: {reason}"] if reason else [],
    )


def analyse(raw_bytes: bytes, hint: Optional[str], config, progress: Progress,
            capture_type: Optional[str] = None) -> Analysis:
    """Pick the backend and run it. auto: a model error re-runs this job on the
    stand-in. models: errors propagate (the job fails, the raw image is kept)."""
    mode = cv_backend.configured_mode(config)
    models = cv_backend.get_models(config)  # raises CVUnavailable in `models` mode
    if models is None:
        return analyse_with_heuristic(raw_bytes, hint, progress, reason=cv_backend.status(config).get("reason"),
                                      capture_type=capture_type)
    try:
        return analyse_with_models(models, raw_bytes, hint, progress, capture_type)
    except Exception as exc:
        if mode == "models":
            raise
        logger.error(f"CV models failed on this image ({exc}); using the heuristic stand-in.", exc_info=True)
        return analyse_with_heuristic(raw_bytes, hint, progress, reason=f"model error: {exc}",
                                      capture_type=capture_type)


def execute_cv_pipeline(job_id: str, item_id: str, app=None):
    from flask import current_app

    from app.models.base import db
    from app.models.item import FAILED, READY, VALID_CATEGORIES, Item
    from app.models.job import AsyncJob

    def run_with_db():
        job = db.session.get(AsyncJob, job_id)
        item = db.session.get(Item, item_id)
        if not job or not item:
            logger.error(f"CV job {job_id} or item {item_id} not found.")
            return

        def progress(pct: int, step: str) -> None:
            job.progress = pct
            job.current_step = step
            db.session.commit()

        try:
            job.status = "processing"
            progress(15, "Downloading raw image")
            raw_bytes = storage_service.get_file_bytes(item.raw_image_key)
            if not raw_bytes:
                raise ValueError(f"Raw image {item.raw_image_key} could not be retrieved from storage.")

            hint = item.category if item.category in VALID_CATEGORIES else None
            result = analyse(raw_bytes, hint, current_app.config, progress, item.capture_type)
            tags = result.classification

            processed_key = f"processed/{item.user_id}/{item.id}.png"
            storage_service.upload_file(result.processed_png, processed_key, content_type="image/png")
            item.processed_image_key = processed_key

            if not item.color or item.color == "auto":
                item.color = result.color
            item.secondary_color = result.secondary_color
            if hint is None:
                item.category = tags.category
            if not item.subcategory:
                item.subcategory = tags.subcategory
            if not item.style_tags:
                item.style_tags = tags.style_tags
            item.weather_suitability = weather_suitability_for(item.category, item.subcategory)
            if is_placeholder_name(item.name):
                item.name = auto_name(item.color, item.subcategory, item.category)
            item.embedding = result.embedding
            item.cv_backend = result.backend
            item.needs_review = bool(result.needs_review or item.needs_review)
            item.status = READY

            job.progress = 100
            job.current_step = ("Garment analysis completed" if result.backend == cv_backend.MODELS
                                else "Garment analysis completed (heuristic stand-in; please check the tags)")
            job.status = "completed"
            job.result_data = {
                "category": item.category,
                "subcategory": item.subcategory,
                "color": item.color,
                "secondary_color": item.secondary_color,
                "style_tags": item.style_tags,
                "weather_suitability": item.weather_suitability,
                "needs_review": item.needs_review,
                "has_embedding": True,
                "cv_backend": result.backend,
                "confidence": tags.confidence if result.backend == cv_backend.MODELS else None,
                "device": result.device,
                "notes": result.notes,
            }
            db.session.commit()
            logger.info(f"CV pipeline ({result.backend}) completed for item {item.id}")

        except Exception as e:
            logger.error(f"CV pipeline error for item {item_id}: {e}", exc_info=True)
            try:
                db.session.rollback()
                failed_job = db.session.get(AsyncJob, job_id)
                if failed_job:
                    failed_job.status = "failed"
                    failed_job.error_message = str(e)
                    failed_job.current_step = f"Failed during analysis: {str(e)[:70]}"
                failed_item = db.session.get(Item, item_id)
                if failed_item and failed_item.status != READY:
                    failed_item.status = FAILED
                db.session.commit()
            except Exception as persist_err:
                logger.error(f"Could not persist failure state for job {job_id}: {persist_err}")

    if app:
        with app.app_context():
            run_with_db()
    else:
        run_with_db()


@celery_app.task(name="app.tasks.cv_pipeline.process_garment_task", bind=True)
def process_garment_task(self, job_id: str, item_id: str):
    """Celery task entry point."""
    from app import create_app
    app = create_app()
    execute_cv_pipeline(job_id, item_id, app)


def dispatch_cv_pipeline(job_id: str, item_id: str, app=None):
    """Queue the CV pipeline (Celery), or run it in the local pool / inline under tests."""
    dispatch(process_garment_task, execute_cv_pipeline, job_id, item_id, app=app, label="CV")
