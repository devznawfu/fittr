import io
import uuid
from datetime import datetime, timedelta, timezone
from flask import Blueprint, request, jsonify, g, send_file, current_app
from app.models.base import db
from app.models.item import FAILED, PROCESSING, Item, VALID_CATEGORIES
from app.models.job import AsyncJob
from app.models.outfit import OutfitItem
from app.core.middleware import jwt_required, validate_request, rate_limit, validate_image_upload, audit_log
from app.schemas.item import ItemUpdateSchema
from app.schemas.capture import parse_capture_upload
from app.cv.capture import CAPTURE_TYPES
from app.cv.naming import auto_name, is_automatic_name
from app.services.s3_service import storage_service
from app.cv.weather_lookup import weather_suitability_for
from app.tasks.cv_pipeline import dispatch_cv_pipeline
from app.tasks.preference import dispatch_preference_update

items_bp = Blueprint("items", __name__, url_prefix="/api/items")

@items_bp.route("", methods=["POST"])
@jwt_required
@rate_limit(max_requests=25, window_seconds=60)
def upload_item():
    """
    Multipart upload of garment photo.
    Validates MIME type & dimensions, stores raw photo, enqueues CV task, and returns job_id.
    """
    # One account can't fill the (shared) server's disk: cap the closet.
    limit = int(current_app.config.get("MAX_ITEMS_PER_USER") or 300)
    if Item.query.filter_by(user_id=g.user_id).count() >= limit:
        return jsonify({"error": {
            "code": "CLOSET_FULL",
            "message": f"Your closet holds up to {limit} pieces. Delete a few to add more.",
        }}), 409

    if "file" not in request.files:
        return jsonify({
            "error": {
                "code": "MISSING_FILE",
                "message": "Multipart form data must include a 'file' parameter."
            }
        }), 400

    file_obj = request.files["file"]
    is_valid, err_msg, file_bytes, img_fmt, dims = validate_image_upload(file_obj)
    if not is_valid:
        if "exceeds maximum allowed size" in err_msg.lower():
            status_code = 413
            code = "PAYLOAD_TOO_LARGE"
        elif "format" in err_msg.lower():
            status_code = 415
            code = "UNSUPPORTED_MEDIA_TYPE"
        else:
            status_code = 400
            code = "INVALID_IMAGE"

        return jsonify({
            "error": {
                "code": code,
                "message": err_msg
            }
        }), status_code

    # Guided capture (CLAUDE.md section 10): the capture type is the category
    # hint; a failed check, or no checks at all (gallery fallback), means review.
    capture, capture_err = parse_capture_upload(request.form)
    if capture_err:
        return jsonify({"error": {"code": "VALIDATION_ERROR", "message": capture_err}}), 400
    capture_type = CAPTURE_TYPES[capture.capture_type] if capture else None

    # User provided optional hints (or default to auto-detected)
    # Form hints are trimmed to the column sizes; an unknown category is no hint.
    name = (request.form.get("name") or "").strip()[:120] or (capture_type.label if capture_type else "New Garment")
    category = capture_type.category if capture_type else (request.form.get("category") or "auto").strip().lower()
    if category not in VALID_CATEGORIES:
        category = "auto"
    color = (request.form.get("color") or "auto").strip().lower()[:50] or "auto"

    # Generate persistent IDs
    item_id = str(uuid.uuid4())
    raw_key = f"raw/{g.user_id}/{item_id}.{img_fmt}"

    # Extract: keep the raw photo unchanged. If the store is down, say so and
    # save nothing (no item or job row without its photo).
    try:
        storage_service.upload_file(file_bytes, raw_key, content_type=f"image/{img_fmt}")
    except Exception:
        current_app.logger.error(f"Storage unavailable for upload {raw_key}", exc_info=True)
        return jsonify({"error": {
            "code": "STORAGE_UNAVAILABLE",
            "message": "Couldn't save the photo right now. Nothing was added; try again in a minute.",
        }}), 503

    # Create Item record in DB
    item = Item(
        id=item_id,
        user_id=g.user_id,
        name=name,
        category=category,
        color=color,
        raw_image_key=raw_key,
        capture_type=capture.capture_type if capture else None,
        needs_review=bool(capture and capture.needs_review),
        status=PROCESSING,
    )
    db.session.add(item)

    # Create AsyncJob for tracking CV pipeline
    job = AsyncJob(
        user_id=g.user_id,
        task_type="cv_pipeline",
        status="queued",
        item_id=item_id,
        progress=5,
        current_step="Image uploaded, awaiting computer vision queue"
    )
    db.session.add(job)
    db.session.commit()

    # Dispatch CV pipeline (Celery or background worker)
    dispatch_cv_pipeline(job.id, item_id)
    audit_log("garment_uploaded", g.user_id, {"item_id": item_id, "job_id": job.id})

    return jsonify({
        "message": "Garment uploaded successfully. Computer vision pipeline initiated.",
        "job_id": job.id,
        "item_id": item.id,
        "status": "queued"
    }), 202

def expire_if_stale(job: AsyncJob) -> None:
    """A job nobody has touched for JOB_STALE_MINUTES (worker down, or the API
    restarted mid-job in thread-pool mode) is failed, so the client stops
    polling with a reason instead of spinning forever. If the worker finishes
    it after all, the pipeline still marks it completed and the piece ready."""
    if job.status not in ("queued", "processing"):
        return
    minutes = int(current_app.config.get("JOB_STALE_MINUTES") or 15)
    touched = job.updated_at or job.created_at
    if touched is None:
        return
    if touched.tzinfo is None:  # SQLite hands back naive UTC
        touched = touched.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - touched < timedelta(minutes=minutes):
        return
    job.status = "failed"
    job.error_message = (f"The garment processor didn't finish within {minutes} minutes (it may have "
                         "restarted). Your photo is kept: delete this piece and shoot it again.")
    job.current_step = "Stopped: the processor didn't answer"
    item = Item.query.filter_by(id=job.item_id, user_id=job.user_id).first() if job.item_id else None
    if item and item.status == PROCESSING:
        item.status = FAILED
    db.session.commit()
    audit_log("cv_job_expired", job.user_id, {"job_id": job.id, "item_id": job.item_id})


@items_bp.route("/jobs/<job_id>", methods=["GET"])
@jwt_required
def get_job_status(job_id: str):
    """
    Polls the asynchronous CV processing status.
    Protected by IDOR check: verified against g.user_id.
    """
    job = AsyncJob.query.filter_by(id=job_id, user_id=g.user_id).first()
    if not job:
        return jsonify({
            "error": {
                "code": "JOB_NOT_FOUND",
                "message": "Processing job not found."
            }
        }), 404

    expire_if_stale(job)
    resp = job.to_dict()
    if job.item_id:
        item = Item.query.filter_by(id=job.item_id, user_id=g.user_id).first()
        if item:
            resp["item"] = item.to_dict(get_signed_url_fn=storage_service.generate_signed_url)

    return jsonify(resp), 200

@items_bp.route("", methods=["GET"])
@jwt_required
def list_items():
    """
    Lists wardrobe garments for current user with optional filtering by category & color.
    """
    query = Item.query.filter_by(user_id=g.user_id)

    cat = request.args.get("category")
    if cat:
        query = query.filter(Item.category == cat.lower().strip())

    color = request.args.get("color")
    if color:
        query = query.filter(Item.color == color.lower().strip())

    needs_review = request.args.get("needs_review")
    if needs_review is not None:
        val = needs_review.lower() in ("true", "1", "yes")
        query = query.filter(Item.needs_review == val)

    items = query.order_by(Item.created_at.desc()).all()

    return jsonify({
        "items": [it.to_dict(get_signed_url_fn=storage_service.generate_signed_url) for it in items],
        "count": len(items)
    }), 200

@items_bp.route("/<item_id>", methods=["GET"])
@jwt_required
def get_item(item_id: str):
    """
    Retrieves item details. Enforces IDOR security.
    """
    item = Item.query.filter_by(id=item_id, user_id=g.user_id).first()
    if not item:
        return jsonify({
            "error": {
                "code": "ITEM_NOT_FOUND",
                "message": "Garment item not found."
            }
        }), 404

    return jsonify({
        "item": item.to_dict(get_signed_url_fn=storage_service.generate_signed_url)
    }), 200

@items_bp.route("/<item_id>", methods=["PATCH"])
@jwt_required
@validate_request(ItemUpdateSchema)
def update_item(item_id: str, validated_data: ItemUpdateSchema):
    """
    Allows user to correct or enhance CV auto-tags (category, color, subcategory, style_tags).
    Enforces IDOR security.
    """
    item = Item.query.filter_by(id=item_id, user_id=g.user_id).first()
    if not item:
        return jsonify({
            "error": {
                "code": "ITEM_NOT_FOUND",
                "message": "Garment item not found."
            }
        }), 404

    # An automatic name ("Navy jeans") follows corrected tags; a typed one stays.
    auto_named = is_automatic_name(item.name, item.color, item.subcategory, item.category)

    if validated_data.name is not None:
        item.name = validated_data.name
    if validated_data.category is not None:
        cat_clean = validated_data.category.lower().strip()
        if cat_clean in VALID_CATEGORIES:
            item.category = cat_clean
    if validated_data.subcategory is not None:
        item.subcategory = validated_data.subcategory
    if validated_data.color is not None:
        item.color = validated_data.color.lower().strip()
    if validated_data.secondary_color is not None:
        item.secondary_color = validated_data.secondary_color
    if validated_data.style_tags is not None:
        item.style_tags = validated_data.style_tags
    if validated_data.season is not None:
        item.season = validated_data.season
    if validated_data.weather_suitability is not None:
        item.weather_suitability = validated_data.weather_suitability
    elif validated_data.category is not None or validated_data.subcategory is not None:
        # A corrected tag re-derives the range (section 7.3 lookup), so the
        # weather filter never works from a stale one.
        item.weather_suitability = weather_suitability_for(item.category, item.subcategory)
    if validated_data.needs_review is not None:
        item.needs_review = validated_data.needs_review
    tags_changed = any(v is not None for v in (validated_data.category, validated_data.subcategory, validated_data.color))
    if validated_data.name is None and auto_named and tags_changed and item.processed_image_key:
        item.name = auto_name(item.color, item.subcategory, item.category)

    db.session.commit()
    audit_log("item_tags_updated", g.user_id, {"item_id": item.id})

    return jsonify({
        "message": "Garment details updated successfully.",
        "item": item.to_dict(get_signed_url_fn=storage_service.generate_signed_url)
    }), 200

@items_bp.route("/<item_id>", methods=["DELETE"])
@jwt_required
def delete_item(item_id: str):
    """
    Deletes item, purges embedding, and removes storage images.
    Enforces IDOR security.
    """
    item = Item.query.filter_by(id=item_id, user_id=g.user_id).first()
    if not item:
        return jsonify({
            "error": {
                "code": "ITEM_NOT_FOUND",
                "message": "Garment item not found."
            }
        }), 404

    # Clean up files from storage
    if item.raw_image_key:
        storage_service.delete_file(item.raw_image_key)
    if item.processed_image_key:
        storage_service.delete_file(item.processed_image_key)

    # Remove the garment from past outfits (explicit: SQLite does not enforce FK cascades here).
    OutfitItem.query.filter_by(item_id=item.id).delete(synchronize_session=False)
    db.session.delete(item)
    db.session.commit()
    audit_log("item_deleted", g.user_id, {"item_id": item_id})
    # The deleted garment must leave the taste vector too.
    dispatch_preference_update(g.user_id)

    return jsonify({
        "message": "Garment deleted successfully."
    }), 200

@items_bp.route("/media/<path:key>", methods=["GET"])
def serve_signed_media(key: str):
    """
    Serves garment images in every storage mode (S3/MinIO or local disk).
    Verifies the HMAC signature and expiry, so the bucket itself stays private.
    """
    expires = request.args.get("expires")
    sig = request.args.get("sig")

    if not expires or not sig:
        return jsonify({"error": {"code": "FORBIDDEN", "message": "Missing signed URL parameters."}}), 403

    try:
        expires_ts = int(expires)
    except ValueError:
        return jsonify({"error": {"code": "FORBIDDEN", "message": "Invalid expiration timestamp."}}), 403

    if not storage_service.verify_signed_url(key, expires_ts, sig):
        return jsonify({"error": {"code": "FORBIDDEN", "message": "Signed URL signature invalid or expired."}}), 403

    file_bytes = storage_service.get_file_bytes(key)
    if not file_bytes:
        return jsonify({"error": {"code": "NOT_FOUND", "message": "Image not found."}}), 404

    content_type = {"png": "image/png", "webp": "image/webp"}.get(key.rsplit(".", 1)[-1].lower(), "image/jpeg")
    return send_file(
        io.BytesIO(file_bytes),
        mimetype=content_type,
        as_attachment=False
    )

