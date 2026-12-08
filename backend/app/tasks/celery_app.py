import os
from celery import Celery
from celery.signals import worker_process_init

def make_celery(app_name=__name__):
    redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    broker_url = os.getenv("CELERY_BROKER_URL", redis_url)
    result_backend = os.getenv("CELERY_RESULT_BACKEND", redis_url)

    celery = Celery(
        app_name,
        broker=broker_url,
        backend=result_backend,
        include=["app.tasks.cv_pipeline", "app.tasks.preference"]
    )

    celery.conf.update(
        task_serializer="json",
        accept_content=["json"],
        result_serializer="json",
        timezone="UTC",
        enable_utc=True,
        task_track_started=True,
        # Job state lives in async_jobs, never in Celery results; not storing them
        # also keeps a dead Redis from stalling each publish on the result store.
        task_ignore_result=True,
        task_time_limit=300,  # 5 min max for CV segmentation
        # Fail fast when Redis is down: by default kombu keeps retrying the
        # broker (measured: 64 s per upload), which froze the request.
        # dispatch() then runs the job in the local pool instead.
        broker_connection_timeout=1,
        task_publish_retry=False,
        broker_transport_options={"socket_connect_timeout": 1, "socket_timeout": 2,
                                  "max_retries": 0},
        redis_socket_connect_timeout=1,
        redis_socket_timeout=2,
    )

    return celery

celery_app = make_celery()


@worker_process_init.connect
def _warm_up_cv_models(**_kwargs):
    """Load SAM2 + OpenFashionCLIP when a worker process starts, so the first
    upload doesn't wait for them (CV_WARM_UP=false to skip)."""
    from app.config import Config
    from app.cv.backend import warm_up

    config = {key: getattr(Config, key) for key in ("CV_BACKEND", "CV_MODEL_DIR", "CV_DEVICE", "CV_WARM_UP")}
    if config["CV_WARM_UP"]:
        warm_up(config)

