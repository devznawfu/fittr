"""Which CV backend runs, and why (CLAUDE.md section 3.4: never claim the
models run when they don't).

CV_BACKEND:
  auto       real models when they load, else the labelled stand-in (default)
  models     real models only; a job fails if they can't run
  heuristic  the stand-in only (tests, or a machine without the models)
"""
import importlib.util
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from app.cv import models as cv_models
from app.services.vectors import MODEL_SPACE, STAND_IN_SPACE

logger = logging.getLogger("fittr.cv")

MODELS = MODEL_SPACE
HEURISTIC = STAND_IN_SPACE
MODES = ("auto", "models", "heuristic")


class CVUnavailable(RuntimeError):
    """CV_BACKEND=models and the models can't run."""


@dataclass
class _State:
    models: Optional[object] = None
    error: Optional[str] = None
    loaded: bool = False


_state = _State()
_lock = threading.Lock()


def configured_mode(config) -> str:
    mode = str(config.get("CV_BACKEND", "auto")).strip().lower()
    return mode if mode in MODES else "auto"


def missing_reason(model_dir: Path) -> Optional[str]:
    """Why the models can't load, without loading them (cheap; for /api/health)."""
    missing = [name for name in cv_models.REQUIRED_PACKAGES if importlib.util.find_spec(name) is None]
    if missing:
        return f"packages not installed: {', '.join(missing)} (pip install -r requirements-cv.txt)"
    if not cv_models.openfashionclip_path(model_dir).exists() or not cv_models.sam2_is_cached(model_dir):
        return "weights not downloaded (run: flask cv-download)"
    return None


def get_models(config):
    """The loaded FashionModels, or None when the stand-in should run.
    Loads once per process. Raises CVUnavailable in `models` mode."""
    mode = configured_mode(config)
    if mode == HEURISTIC:
        return None
    with _lock:
        if not _state.loaded:
            model_dir = Path(config.get("CV_MODEL_DIR"))
            reason = missing_reason(model_dir)
            if reason is None:
                try:
                    _state.models = cv_models.FashionModels(model_dir, device=config.get("CV_DEVICE") or None)
                except Exception as exc:  # a broken install must not take uploads down in auto mode
                    reason = f"model load failed: {exc}"
            _state.error = reason
            _state.loaded = True
            if reason:
                logger.warning(f"CV models unavailable ({reason}); "
                               f"{'jobs will fail' if mode == 'models' else 'using the heuristic stand-in'}.")
    if _state.models is None and mode == "models":
        raise CVUnavailable(_state.error or "CV models unavailable")
    return _state.models


def status(config) -> dict:
    """For /api/health: which backend uploads will use, and why."""
    mode = configured_mode(config)
    if mode == HEURISTIC:
        return {"mode": mode, "active": HEURISTIC, "reason": "CV_BACKEND=heuristic", "device": None}
    if _state.loaded:
        reason = _state.error
        device = getattr(_state.models, "device", None)
    else:
        reason = missing_reason(Path(config.get("CV_MODEL_DIR")))
        device = None
    if reason is None:
        return {"mode": mode, "active": MODELS, "reason": None,
                "device": device, "loaded": _state.loaded}
    return {"mode": mode, "active": None if mode == "models" else HEURISTIC, "reason": reason, "device": None}


def warm_up(config) -> None:
    """Load the models now (worker start) so the first upload doesn't wait."""
    try:
        get_models(config)
    except CVUnavailable:
        pass


_loader: Optional[threading.Thread] = None
_loader_lock = threading.Lock()


def start_background_load(config) -> None:
    """Load the models on a background thread, once per process (no-op when
    they are loaded, loading, or the stand-in is configured)."""
    global _loader
    if configured_mode(config) == HEURISTIC or _state.loaded:
        return
    with _loader_lock:
        if _loader is not None and _loader.is_alive():
            return
        _loader = threading.Thread(target=warm_up, args=(config,), name="cv-warm-up", daemon=True)
        _loader.start()


def ready_models(config):
    """For request threads (/api/capture/check): the loaded models, or None
    when they aren't ready. Never blocks on a load; starts one if none ran."""
    if configured_mode(config) == HEURISTIC:
        return None
    if _state.loaded:
        return _state.models
    start_background_load(config)
    return None


def is_loading(config) -> bool:
    return configured_mode(config) != HEURISTIC and not _state.loaded


def _reset_for_tests(models=None, error=None, loaded=False) -> None:
    _state.models, _state.error, _state.loaded = models, error, loaded


def _join_loader_for_tests(timeout: float = 5) -> None:
    if _loader is not None:
        _loader.join(timeout)
