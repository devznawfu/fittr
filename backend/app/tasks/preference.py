"""Preference (taste) vector update, always run in the background (CLAUDE.md
section 8). It is recomputed from the whole feedback log, so running it twice
gives the same answer and deleted items drop out."""
import logging
from datetime import datetime, timezone
from typing import List, Optional

from app.services.vectors import embedding_space, l2_normalize, preferred_space, weighted_mean
from app.tasks.celery_app import celery_app
from app.tasks.dispatch import dispatch

logger = logging.getLogger("fittr.preference")

ACTION_WEIGHTS = {"accept": 1.0, "worn": 1.5}


def recompute_preference_vector(user_id: str) -> Optional[List[float]]:
    from app.models.base import db
    from app.models.item import Item
    from app.models.outfit import OutfitFeedback, OutfitItem
    from app.models.preference import UserPreferenceVector

    rows = (
        db.session.query(OutfitFeedback.action, Item.embedding, Item.cv_backend)
        .join(OutfitItem, OutfitItem.outfit_id == OutfitFeedback.outfit_id)
        .join(Item, Item.id == OutfitItem.item_id)
        .filter(
            OutfitFeedback.user_id == user_id,
            OutfitFeedback.action.in_(tuple(ACTION_WEIGHTS)),
            Item.user_id == user_id,
            Item.embedding.isnot(None),
        )
        .all()
    )
    # One vector space only: a stand-in vector and an OpenFashionCLIP vector
    # can't be averaged (or compared) meaningfully.
    space = preferred_space(backend for _, _, backend in rows)
    mean = weighted_mean((ACTION_WEIGHTS[action], emb) for action, emb, backend in rows
                         if embedding_space(backend) == space)
    vector = l2_normalize(mean) if mean else None

    existing = db.session.get(UserPreferenceVector, user_id)
    if vector is None:
        if existing is not None:
            db.session.delete(existing)
    elif existing is None:
        db.session.add(UserPreferenceVector(user_id=user_id, vector=vector, cv_backend=space))
    else:
        existing.vector = vector
        existing.cv_backend = space
        existing.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    logger.info(f"Preference vector for {user_id}: {'updated' if vector else 'cleared'} from {len(rows)} rows.")
    return vector


def _run(user_id: str, app=None) -> None:
    from flask import current_app, has_app_context

    if app is None or (has_app_context() and current_app._get_current_object() is app):
        recompute_preference_vector(user_id)
        return
    with app.app_context():
        recompute_preference_vector(user_id)


@celery_app.task(name="fittr.update_preference_vector")
def update_preference_vector_task(user_id: str):
    from app import create_app
    app = create_app()
    with app.app_context():
        recompute_preference_vector(user_id)


def dispatch_preference_update(user_id: str, app=None) -> str:
    return dispatch(update_preference_vector_task, _run, user_id, app=app, label="preference")
