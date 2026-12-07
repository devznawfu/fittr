"""Guided capture, check 6 "right type" (CLAUDE.md sections 6 and 10.2).

POST /api/capture/check: one small camera frame + the selected capture type ->
does OpenFashionCLIP (zero-shot, pretrained) agree that this is that type?
Nothing is stored. It is a synchronous forward pass on the request thread: a
deliberate, bounded exception to section 11 (one CLIP pass, ~70 ms on CPU),
because the camera needs the answer while the user is still aiming."""
import io
import logging

from flask import Blueprint, current_app, jsonify, request
from PIL import Image
from pydantic import ValidationError

from app.core.middleware import jwt_required, rate_limit
from app.cv import backend as cv_backend
from app.cv.capture import decide_match
from app.schemas.capture import CaptureCheckForm

logger = logging.getLogger("fittr.capture")

capture_bp = Blueprint("capture", __name__, url_prefix="/api/capture")

MAX_FRAME_BYTES = 60 * 1024
MAX_FRAME_SIDE = 224


def _error(status: int, code: str, message: str):
    return jsonify({"error": {"code": code, "message": message}}), status


def _read_frame(file_storage):
    """Frame guard: (PIL RGB image, None) or (None, error response)."""
    if file_storage is None:
        return None, _error(400, "MISSING_FRAME", "Multipart form data must include a 'frame' JPEG.")
    data = file_storage.read(MAX_FRAME_BYTES + 1)
    if len(data) > MAX_FRAME_BYTES:
        return None, _error(413, "PAYLOAD_TOO_LARGE", "Frame exceeds 60 KB; send a 224 px JPEG.")
    if not data.startswith(b"\xff\xd8\xff"):
        return None, _error(415, "UNSUPPORTED_MEDIA_TYPE", "Frame must be a JPEG.")
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.load()
            if max(img.size) > MAX_FRAME_SIDE:
                return None, _error(400, "INVALID_FRAME", f"Frame is {img.size[0]}x{img.size[1]}; "
                                                          f"the long side must be at most {MAX_FRAME_SIDE} px.")
            return img.convert("RGB"), None
    except Exception:
        return None, _error(400, "INVALID_FRAME", "Frame could not be decoded as a JPEG.")


@capture_bp.route("/check", methods=["POST"])
@jwt_required
@rate_limit(max_requests=2, window_seconds=1)
def check_frame():
    try:
        form = CaptureCheckForm(type=request.form.get("type", ""))
    except ValidationError as exc:
        return _error(400, "VALIDATION_ERROR", exc.errors()[0]["msg"])

    image, err = _read_frame(request.files.get("frame"))
    if err:
        return err

    config = current_app.config
    models = cv_backend.ready_models(config)
    if models is None:
        if cv_backend.is_loading(config):
            message = "The CV models are still loading; the type check will work in a moment."
        else:
            reason = cv_backend.status(config).get("reason") or "models unavailable"
            message = f"The type check needs the real models; the heuristic stand-in is active ({reason})."
        return _error(503, "CHECK_UNAVAILABLE", message)

    try:
        probabilities = models.capture_probabilities(image)
    except Exception as exc:  # the camera degrades to "not checked", never a crash
        logger.error(f"Capture check failed: {exc}", exc_info=True)
        return _error(503, "CHECK_UNAVAILABLE", "The type check failed on this frame.")
    return jsonify(decide_match(probabilities, form.type)), 200
