import uuid
from app.models.base import db
from app.models.item import Item
from app.models.job import AsyncJob
from app.tasks.cv_pipeline import execute_cv_pipeline

def test_cv_pipeline_failure_handling(app):
    with app.app_context():
        user_id = str(uuid.uuid4())
        item_id = str(uuid.uuid4())
        job_id = str(uuid.uuid4())

        # Create item with nonexistent raw image key so pipeline fails at retrieval
        item = Item(
            id=item_id,
            user_id=user_id,
            name="Broken Item",
            category="upperwear",
            color="auto",
            raw_image_key="nonexistent/key.png"
        )
        job = AsyncJob(
            id=job_id,
            user_id=user_id,
            task_type="cv_pipeline",
            status="queued",
            item_id=item_id
        )
        db.session.add(item)
        db.session.add(job)
        db.session.commit()

        # Execute CV pipeline
        execute_cv_pipeline(job_id, item_id, app=app)

        # Refresh job
        db.session.expire_all()
        updated_job = db.session.get(AsyncJob, job_id)
        assert updated_job.status == "failed"
        assert updated_job.error_message is not None
        assert "not found" in updated_job.error_message.lower() or "retrieved" in updated_job.error_message.lower()
