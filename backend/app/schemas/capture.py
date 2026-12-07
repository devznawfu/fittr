"""Guided capture payloads (CLAUDE.md sections 6 and 10). Both arrive as
multipart form fields, so the handlers validate them with these models
explicitly instead of through @validate_request (which reads JSON)."""
import json
from typing import Optional, Tuple

from pydantic import BaseModel, ConfigDict, StrictBool, ValidationError, field_validator

from app.cv.capture import CAPTURE_TYPES


def _capture_type(value: str) -> str:
    key = (value or "").strip().lower()
    if key not in CAPTURE_TYPES:
        raise ValueError(f"type must be one of: {', '.join(CAPTURE_TYPES)}")
    return key


class CaptureCheckForm(BaseModel):
    """POST /api/capture/check form fields (besides the `frame` file)."""
    type: str

    @field_validator("type")
    @classmethod
    def _known_type(cls, value: str) -> str:
        return _capture_type(value)


class CaptureChecks(BaseModel):
    """Which section 10.2 checks passed when the photo was taken.
    true = passed, false = failed, null/missing = not checked."""
    model_config = ConfigDict(extra="forbid")

    light: Optional[StrictBool] = None
    steady: Optional[StrictBool] = None
    background: Optional[StrictBool] = None
    in_frame: Optional[StrictBool] = None
    fills: Optional[StrictBool] = None
    type: Optional[StrictBool] = None

    @property
    def any_failed(self) -> bool:
        return any(value is False for value in self.model_dump().values())


class CaptureUploadFields(BaseModel):
    capture_type: str
    capture_checks: Optional[CaptureChecks] = None

    @field_validator("capture_type")
    @classmethod
    def _known_type(cls, value: str) -> str:
        return _capture_type(value)

    @property
    def needs_review(self) -> bool:
        """Gallery fallback (no checks) or any failed check -> review (10.2)."""
        return self.capture_checks is None or self.capture_checks.any_failed


def parse_capture_upload(form) -> Tuple[Optional[CaptureUploadFields], Optional[str]]:
    """(fields, None), (None, None) when the upload is not a guided capture,
    or (None, error message)."""
    raw_type = form.get("capture_type")
    if not raw_type:
        return None, None
    raw_checks = form.get("capture_checks")
    try:
        checks = json.loads(raw_checks) if raw_checks else None
    except ValueError:
        return None, "capture_checks must be a JSON object."
    try:
        return CaptureUploadFields(capture_type=raw_type, capture_checks=checks), None
    except ValidationError as exc:
        return None, "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
