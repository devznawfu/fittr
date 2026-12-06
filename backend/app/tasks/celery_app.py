import os
from celery import Celery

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
        task_time_limit=300,  # 5 min max for CV segmentation
    )

    return celery

celery_app = make_celery()

