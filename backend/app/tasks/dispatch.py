"""Hands background work to the Celery queue (message-oriented middleware), or
to a local thread pool when there is no broker (CLAUDE.md section 4 dev
fallback). Under tests the work runs inline so tests can check its result."""
import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

logger = logging.getLogger("fittr.dispatch")
local_thread_pool = ThreadPoolExecutor(max_workers=3)


def dispatch(celery_task, local_fn: Callable[..., Any], *args: Any, app=None, label: str = "task") -> str:
    """Run `celery_task.delay(*args)`, or `local_fn(*args, app)` locally."""
    from flask import current_app, has_app_context

    actual_app = app or (current_app._get_current_object() if has_app_context() else None)

    if actual_app is not None and actual_app.config.get("TESTING"):
        local_fn(*args, actual_app)
        return "inline"

    if actual_app is not None and actual_app.config.get("USE_CELERY", False):
        try:
            celery_task.delay(*args)
            logger.info(f"Dispatched {label} task to the Celery queue.")
            return "celery"
        except Exception as exc:
            logger.info(f"Celery queue error ({exc}); running the {label} task in the local pool.")

    local_thread_pool.submit(local_fn, *args, actual_app)
    return "thread"
