"""Hands background work to the Celery queue (message-oriented middleware), or
to a local thread pool when there is no broker (CLAUDE.md section 4 dev
fallback). Under tests the work runs inline so tests can check its result."""
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

logger = logging.getLogger("fittr.dispatch")
local_thread_pool = ThreadPoolExecutor(max_workers=3)

# After the broker fails, skip it for a while: each try still costs about a
# second, and while Redis is down every upload would pay it.
BROKER_RETRY_SECONDS = 30
_broker_down_until = 0.0
_broker_lock = threading.Lock()


def _broker_skipped() -> bool:
    return time.monotonic() < _broker_down_until


def _mark_broker_down() -> None:
    global _broker_down_until
    with _broker_lock:
        _broker_down_until = time.monotonic() + BROKER_RETRY_SECONDS


def dispatch(celery_task, local_fn: Callable[..., Any], *args: Any, app=None, label: str = "task") -> str:
    """Run `celery_task.delay(*args)`, or `local_fn(*args, app)` locally."""
    from flask import current_app, has_app_context

    actual_app = app or (current_app._get_current_object() if has_app_context() else None)

    if actual_app is not None and actual_app.config.get("TESTING"):
        local_fn(*args, actual_app)
        return "inline"

    if actual_app is not None and actual_app.config.get("USE_CELERY", False) and not _broker_skipped():
        try:
            celery_task.delay(*args)
            logger.info(f"Dispatched {label} task to the Celery queue.")
            return "celery"
        except Exception as exc:
            _mark_broker_down()
            logger.warning(f"Celery queue error ({exc}); running the {label} task in the local pool "
                           f"(the queue is skipped for {BROKER_RETRY_SECONDS} s).")

    local_thread_pool.submit(local_fn, *args, actual_app)
    return "thread"
