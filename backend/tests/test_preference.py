import math
import threading

import pytest

from app.models.base import db
from app.models.item import Item
from app.models.outfit import OutfitFeedback, OutfitItem
from app.models.preference import UserPreferenceVector
from app.tasks.dispatch import dispatch
from app.tasks.preference import recompute_preference_vector
from tests.conftest import make_item, make_outfit, make_user, unit


def feedback(outfit, action):
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=outfit.user_id, action=action))
    db.session.commit()


def test_weighted_mean_of_accepted_and_worn(app):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "lowerwear", emb=unit(1))
    feedback(make_outfit(user, [a]), "accept")
    feedback(make_outfit(user, [b]), "worn")
    vec = recompute_preference_vector(user.id)
    norm = math.sqrt(1.0 ** 2 + 1.5 ** 2)
    assert vec[0] == pytest.approx(1.0 / norm)
    assert vec[1] == pytest.approx(1.5 / norm)
    assert db.session.get(UserPreferenceVector, user.id).vector[1] == pytest.approx(1.5 / norm)


def test_accepted_and_worn_outfit_counts_both(app):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "lowerwear", emb=unit(1))
    both = make_outfit(user, [a])
    feedback(both, "accept")
    feedback(both, "worn")
    feedback(make_outfit(user, [b]), "accept")
    vec = recompute_preference_vector(user.id)
    assert vec[0] / vec[1] == pytest.approx(2.5)


def test_rejects_and_missing_embeddings_are_ignored(app):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    no_emb = make_item(user, "lowerwear")
    c = make_item(user, "footwear", emb=unit(2))
    feedback(make_outfit(user, [a, no_emb]), "accept")
    feedback(make_outfit(user, [c]), "reject")
    assert recompute_preference_vector(user.id) == pytest.approx(unit(0))


def test_no_positive_feedback_means_cold_start(app):
    user = make_user()
    db.session.add(UserPreferenceVector(user_id=user.id, vector=unit(3)))
    db.session.commit()
    feedback(make_outfit(user, [make_item(user, "upperwear", emb=unit(0))]), "reject")
    assert recompute_preference_vector(user.id) is None
    assert db.session.get(UserPreferenceVector, user.id) is None


def test_deleted_items_drop_out(app):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "lowerwear", emb=unit(1))
    feedback(make_outfit(user, [a, b]), "accept")
    OutfitItem.query.filter_by(item_id=b.id).delete()
    db.session.delete(db.session.get(Item, b.id))
    db.session.commit()
    assert recompute_preference_vector(user.id) == pytest.approx(unit(0))


def test_dispatch_runs_inline_under_tests(app):
    seen = []
    assert dispatch(None, lambda uid, a: seen.append(uid), "u1", app=app) == "inline"
    assert seen == ["u1"]


def test_dispatch_uses_celery_when_enabled(app):
    calls = []

    class FakeTask:
        def delay(self, *args):
            calls.append(args)

    app.config.update(TESTING=False, USE_CELERY=True)
    try:
        assert dispatch(FakeTask(), lambda *a: None, "u1", app=app) == "celery"
    finally:
        app.config.update(TESTING=True, USE_CELERY=False)
    assert calls == [("u1",)]


def test_dispatch_falls_back_to_the_thread_pool(app):
    done = threading.Event()

    class BrokenTask:
        def delay(self, *args):
            raise ConnectionError("no broker")

    app.config.update(TESTING=False, USE_CELERY=True)
    try:
        mode = dispatch(BrokenTask(), lambda uid, a: done.set(), "u1", app=app)
    finally:
        app.config.update(TESTING=True, USE_CELERY=False)
    assert mode == "thread"
    assert done.wait(2)


def test_a_dead_broker_fails_fast(monkeypatch):
    """Redis down: publishing must fail in seconds, not after kombu's default
    retries (measured 64 s per upload before), so dispatch can fall back."""
    import time
    from app.tasks.celery_app import make_celery
    monkeypatch.setenv("CELERY_BROKER_URL", "redis://127.0.0.1:1/0")
    monkeypatch.setenv("CELERY_RESULT_BACKEND", "redis://127.0.0.1:1/0")
    celery = make_celery("dead-broker-test")

    @celery.task(name="dead_broker_probe")
    def probe():
        return None

    started = time.monotonic()
    with pytest.raises(Exception):
        probe.delay()
    assert time.monotonic() - started < 5


def test_after_a_broker_failure_dispatch_skips_celery_for_a_while(app, monkeypatch):
    from app.tasks import dispatch as dispatch_mod
    calls = []

    class BrokenTask:
        def delay(self, *args):
            calls.append(args)
            raise ConnectionError("no broker")

    clock = [1000.0]
    monkeypatch.setattr(dispatch_mod.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(dispatch_mod, "_broker_down_until", 0.0)
    app.config.update(TESTING=False, USE_CELERY=True)
    try:
        assert dispatch(BrokenTask(), lambda *a: None, "u1", app=app) == "thread"
        assert dispatch(BrokenTask(), lambda *a: None, "u2", app=app) == "thread"
        assert len(calls) == 1  # the second one didn't wait on the dead broker
        clock[0] += dispatch_mod.BROKER_RETRY_SECONDS + 1
        assert dispatch(BrokenTask(), lambda *a: None, "u3", app=app) == "thread"
        assert len(calls) == 2  # tried again once the window passed
    finally:
        app.config.update(TESTING=True, USE_CELERY=False)
