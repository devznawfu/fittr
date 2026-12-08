"""A stand-in vector is never compared with an OpenFashionCLIP vector
(openspec/changes/archive/2026-12-06-real-cv-models/design.md, "Vector spaces")."""
import pytest

from app.cv.backend import HEURISTIC, MODELS
from app.models.base import db
from app.models.outfit import OutfitFeedback
from app.models.preference import UserPreferenceVector
from app.services.ai_engine import ScoringContext
from app.services.candidates import resolve_preference_vector, top_k_for_slot
from app.tasks.preference import recompute_preference_vector
from tests.conftest import make_item, make_outfit, make_user, unit


def feedback(outfit, action):
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=outfit.user_id, action=action))
    db.session.commit()


def test_taste_vector_uses_only_the_model_space_when_there_is_one(app):
    user = make_user()
    clip = make_item(user, "upperwear", emb=unit(0), cv_backend=MODELS)
    stand_in = make_item(user, "lowerwear", emb=unit(1), cv_backend=HEURISTIC)
    feedback(make_outfit(user, [clip, stand_in]), "accept")
    assert recompute_preference_vector(user.id) == pytest.approx(unit(0))
    assert db.session.get(UserPreferenceVector, user.id).cv_backend == MODELS


def test_old_rows_without_a_backend_count_as_stand_in(app):
    user = make_user()
    old = make_item(user, "upperwear", emb=unit(2))
    feedback(make_outfit(user, [old]), "worn")
    assert recompute_preference_vector(user.id) == pytest.approx(unit(2))
    assert db.session.get(UserPreferenceVector, user.id).cv_backend == HEURISTIC


def test_cold_start_prefers_the_model_space(app):
    user = make_user()
    items = [make_item(user, "upperwear", emb=unit(0), cv_backend=MODELS),
             make_item(user, "upperwear", emb=unit(1), cv_backend=HEURISTIC)]
    vec, cold, space = resolve_preference_vector(user.id, items)
    assert cold and space == MODELS
    assert vec == pytest.approx(unit(0))


def test_stored_vector_reports_its_space(app):
    user = make_user()
    db.session.add(UserPreferenceVector(user_id=user.id, vector=unit(4), cv_backend=MODELS))
    db.session.commit()
    vec, cold, space = resolve_preference_vector(user.id, [])
    assert not cold and space == MODELS


def test_other_space_items_rank_after_comparable_ones(app):
    user = make_user()
    # The stand-in item's vector equals the preference exactly; it must still
    # not win, because the comparison would be meaningless.
    stand_in = make_item(user, "upperwear", emb=unit(0), cv_backend=HEURISTIC)
    far = make_item(user, "upperwear", emb=unit(5), cv_backend=MODELS)
    ranked = top_k_for_slot(user.id, [stand_in, far], unit(0), space=MODELS)
    assert [it.id for it in ranked] == [far.id, stand_in.id]


def test_other_space_items_score_neutral(app):
    user = make_user()
    stand_in = make_item(user, "upperwear", emb=unit(0), cv_backend=HEURISTIC)
    same = make_item(user, "upperwear", emb=unit(0), cv_backend=MODELS)
    ctx = ScoringContext(20.0, False, unit(0), {}, [], space=MODELS)
    assert ctx.similarity(stand_in) == 0.5
    assert ctx.similarity(same) == pytest.approx(1.0)
