# Recommender to Spec (Phase 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring outfit generation and feedback to CLAUDE.md section 8: new outfit tables, the weather filter → pgvector candidates → section 8 score pipeline, idempotent feedback, and an async preference-vector update.

**Architecture:** The engine stays a rule-based re-ranker. `app/services/candidates.py` does per-slot top-K by cosine distance (a pgvector SQL query on Postgres, the same ranking in Python on SQLite). `app/services/ai_engine.py` filters, enumerates and scores. Feedback is an append-only table with a unique (outfit, action) constraint; accept/worn dispatch `app/tasks/preference.py` through a shared dispatcher (`app/tasks/dispatch.py`), the same Celery / thread-pool pattern the CV pipeline uses.

**Tech Stack:** Flask 3, SQLAlchemy 2.0.38, Flask-SQLAlchemy 3.1.1, pgvector 0.3.6 (Python) / pgvector extension in `pgvector/pgvector:pg16`, psycopg2, Celery + Redis, pytest; Next.js frontend.

**Spec:** `openspec/changes/archive/2026-12-06-recommender-to-spec/` (`proposal.md`, `design.md`, `specs/recommender/spec.md`). CLAUDE.md sections 5, 6, 8.

## Global Constraints

- Score: `0.40·color_harmony + 0.30·weather_fit + 0.30·preference_similarity − rejected_pair_penalty − recent_penalty`.
- K = 8 candidates per slot; at most 8 × 8 × 8 core combinations.
- Outerwear required below 14 °C when owned; excluded above 26 °C.
- Rejected pair: `0.5 · 2^(−age_days/30)` per pair, summed, capped at 0.5.
- Recent: `max(0.30 · Jaccard · 2^(−age_hours/6))` over outfits from the last 24 h.
- Preference weights: accept 1.0, worn 1.5; reject never touches the vector.
- Every query on `outfits`, `outfit_items`, `outfit_feedback`, `items` filters by `user_id` (IDOR).
- Never compute the preference vector on a request thread (inline only when `TESTING`).
- Feedback body `{action: "accept" | "reject" | "worn", feedback_notes?}`; schema failures are `422 VALIDATION_ERROR` (existing middleware).
- `outfits.status` values stay `generated | accepted | rejected | worn`.
- Keep `calculate_color_harmony`, `calculate_weather_compatibility` and `cosine_similarity` in `ai_engine.py`: the capsule planner uses them.
- Small commits, one concern each, on `feat/recommender-to-spec`. Never push without asking.
- Run tests with `cd backend && .venv/Scripts/python -m pytest -q`.

## File Structure

| File | Responsibility |
|---|---|
| `backend/app/models/outfit.py` (modify) | `Outfit` (no `item_ids` column, new `score`, `pieces`/`feedback` relationships), `OutfitItem`, `OutfitFeedback`, slot/action constants |
| `backend/app/models/preference.py` (create) | `UserPreferenceVector` |
| `backend/app/core/migrations.py` (create) | One-time `item_ids` → `outfit_items` copy; Postgres HNSW index |
| `backend/app/__init__.py` (modify) | Import new models, run migration + index, recompute vectors for migrated users |
| `backend/app/services/vectors.py` (create) | `l2_normalize`, `weighted_mean`, `cosine` |
| `backend/app/services/candidates.py` (create) | Preference vector / cold start; per-slot top-K (pgvector or Python) |
| `backend/app/services/ai_engine.py` (modify) | Weather filter, scoring, enumeration, `generate_outfit` |
| `backend/app/tasks/dispatch.py` (create) | Celery / thread pool / inline dispatch |
| `backend/app/tasks/preference.py` (create) | `recompute_preference_vector`, Celery task, `dispatch_preference_update` |
| `backend/app/tasks/cv_pipeline.py`, `celery_app.py` (modify) | Use shared dispatcher; include preference module |
| `backend/app/api/outfits.py`, `items.py`, `users.py` (modify) | Generate / feedback to contract; delete cleanup |
| `backend/app/schemas/outfit.py` (modify) | Feedback `action`; drop `preferred_*` |
| `frontend/src/lib/api.js`, `frontend/src/pages/roulette/index.js` (modify) | Send `action`; stop sending `preferred_color` |
| `backend/tests/conftest.py` (modify) | `unit`, `make_user`, `make_item`, `make_outfit` helpers |
| `backend/tests/test_migration.py`, `test_preference.py`, `test_feedback.py`, `test_recommender.py` (create) | New tests |

---

### Task 1: Outfit tables, migration and delete cleanup

**Files:**
- Modify: `backend/app/models/outfit.py`
- Create: `backend/app/models/preference.py`, `backend/app/core/migrations.py`
- Modify: `backend/app/__init__.py`, `backend/app/api/outfits.py` (generate only), `backend/app/api/items.py` (delete), `backend/app/api/users.py` (delete)
- Modify: `backend/tests/conftest.py`
- Test: `backend/tests/test_migration.py`

**Interfaces:**
- Produces: `SLOT_ORDER`, `CATEGORY_TO_SLOT`, `ACTION_TO_STATUS`, `slot_for_category(category) -> str`; `Outfit.pieces`, `Outfit.feedback`, `Outfit.item_ids` (property, head-to-toe order), `Outfit.score`; `OutfitItem(outfit_id, item_id, slot)`; `OutfitFeedback(id, outfit_id, user_id, action, created_at)`; `UserPreferenceVector(user_id, vector, updated_at)`; `migrate_outfit_item_ids(conn, logger) -> list[str]` (user ids to recompute); `ensure_vector_index(conn, logger)`. Test helpers `unit(i)`, `make_user(email, style)`, `make_item(user, category, color, lo, hi, rain_safe, emb, tags)`, `make_outfit(user, items, created_at, status)`.

- [ ] **Step 1: Add test helpers to `tests/conftest.py`** (append at the end)

```python
import itertools

_item_counter = itertools.count()


def unit(index, dim=512):
    """A one-hot embedding: handy for predictable cosine similarities."""
    vec = [0.0] * dim
    vec[index] = 1.0
    return vec


def make_user(email="engine@fittr.dev", style=None):
    from app.models.user import User
    user = User(email=email, name="Engine Test", google_id=f"google-sub-{email}", style_preference=style)
    db.session.add(user)
    db.session.commit()
    return user


def make_item(user, category, color="black", lo=10, hi=30, rain_safe=True, emb=None, tags=None):
    from app.models.item import Item
    n = next(_item_counter)
    item = Item(
        user_id=user.id, name=f"{color} {category} {n}", category=category, color=color,
        raw_image_key=f"raw/{user.id}/{n}.png",
        weather_suitability={"min_temp": lo, "max_temp": hi, "rain_safe": rain_safe},
        embedding=emb, style_tags=tags or [],
    )
    db.session.add(item)
    db.session.commit()
    return item


def make_outfit(user, items, created_at=None, status="generated"):
    from app.models.outfit import Outfit, OutfitItem, slot_for_category
    outfit = Outfit(user_id=user.id, name="Test outfit", weather_context={}, status=status)
    if created_at is not None:
        outfit.created_at = created_at
    for item in items:
        outfit.pieces.append(OutfitItem(item_id=item.id, slot=slot_for_category(item.category)))
    db.session.add(outfit)
    db.session.commit()
    return outfit
```

- [ ] **Step 2: Write the failing tests** in `tests/test_migration.py`

```python
import json
import logging

from sqlalchemy import inspect, text

from app.core.migrations import migrate_outfit_item_ids
from app.models.base import db
from app.models.outfit import Outfit, OutfitFeedback, OutfitItem
from app.models.preference import UserPreferenceVector
from app.models.user import User
from tests.conftest import make_item, make_outfit, make_user, unit

LOG = logging.getLogger("test")


def _legacy_outfit(conn, outfit_id, user_id, item_ids, status):
    conn.execute(text(
        "INSERT INTO outfits (id, user_id, name, weather_context, status, is_favorite, item_ids, created_at, updated_at) "
        "VALUES (:id, :u, 'Old', '{}', :s, 0, :ids, '2026-11-01 10:00:00.000000', '2026-11-02 10:00:00.000000')"
    ), {"id": outfit_id, "u": user_id, "s": status, "ids": json.dumps(item_ids)})


def test_legacy_item_ids_are_copied_then_dropped(app):
    user = make_user("legacy@fittr.dev")
    top = make_item(user, "upperwear")
    shoes = make_item(user, "footwear")
    foreign = make_item(make_user("other@fittr.dev"), "lowerwear")

    with db.engine.begin() as conn:
        conn.exec_driver_sql("ALTER TABLE outfits ADD COLUMN item_ids JSON")
        _legacy_outfit(conn, "o1", user.id, [top.id, shoes.id, foreign.id, "gone", top.id], "worn")
        _legacy_outfit(conn, "o2", user.id, [top.id], "generated")
        refresh = migrate_outfit_item_ids(conn, LOG)

    assert refresh == [user.id]
    pieces = {(p.outfit_id, p.item_id, p.slot) for p in OutfitItem.query.all()}
    assert pieces == {("o1", top.id, "top"), ("o1", shoes.id, "footwear"), ("o2", top.id, "top")}
    assert [(f.outfit_id, f.action) for f in OutfitFeedback.query.all()] == [("o1", "worn")]
    assert "item_ids" not in {c["name"] for c in inspect(db.engine).get_columns("outfits")}

    with db.engine.begin() as conn:
        assert migrate_outfit_item_ids(conn, LOG) == []


def test_outfit_returns_pieces_in_head_to_toe_order(app):
    user = make_user()
    shoes = make_item(user, "footwear")
    top = make_item(user, "upperwear")
    cap = make_item(user, "accessories")
    outfit = make_outfit(user, [shoes, top, cap])
    lookup = {i.id: i.to_dict() for i in (shoes, top, cap)}
    data = outfit.to_dict(items_lookup=lookup)
    assert data["item_ids"] == [cap.id, top.id, shoes.id]
    assert [i["slot"] for i in data["items"]] == ["accessory", "top", "footwear"]
    assert data["score"] is None


def test_generate_stores_pieces_with_slots(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 1.0, "lon": 2.0})
    assert res.status_code == 201
    outfit = res.get_json()["outfit"]
    assert {i["slot"] for i in outfit["items"]} == {"top", "bottom"}
    assert {p.slot for p in OutfitItem.query.filter_by(outfit_id=outfit["id"])} == {"top", "bottom"}


def test_deleting_an_item_removes_it_from_outfits(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    top = make_item(user, "upperwear")
    bottom = make_item(user, "lowerwear")
    outfit = make_outfit(user, [top, bottom])
    assert client.delete(f"/api/items/{top.id}", headers=auth_headers).status_code == 200
    db.session.expire_all()
    assert db.session.get(Outfit, outfit.id).item_ids == [bottom.id]


def test_account_delete_clears_outfit_tables(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    outfit = make_outfit(user, [make_item(user, "upperwear"), make_item(user, "lowerwear")])
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=user.id, action="accept"))
    db.session.add(UserPreferenceVector(user_id=user.id, vector=unit(0)))
    db.session.commit()
    assert client.delete("/api/users/me", headers=auth_headers).status_code == 200
    assert OutfitItem.query.count() == 0
    assert OutfitFeedback.query.count() == 0
    assert UserPreferenceVector.query.count() == 0
```

- [ ] **Step 3: Run them to see them fail**

Run: `.venv/Scripts/python -m pytest tests/test_migration.py -q`
Expected: collection error, `ModuleNotFoundError: No module named 'app.core.migrations'`.

- [ ] **Step 4: Rewrite `app/models/outfit.py`**

```python
import uuid
from datetime import datetime, timezone
from typing import Any, List, Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import db


def utc_now():
    return datetime.now(timezone.utc)


# Head-to-toe display order (CLAUDE.md section 3 item 5).
SLOT_ORDER = ("accessory", "outerwear", "top", "bottom", "footwear")
CATEGORY_TO_SLOT = {
    "upperwear": "top",
    "lowerwear": "bottom",
    "footwear": "footwear",
    "outerwear": "outerwear",
    "accessories": "accessory",
}
FEEDBACK_ACTIONS = ("accept", "reject", "worn")
# outfits.status keeps only the latest action, in the form the UI already shows.
ACTION_TO_STATUS = {"accept": "accepted", "reject": "rejected", "worn": "worn"}


def slot_for_category(category: Optional[str]) -> str:
    return CATEGORY_TO_SLOT.get((category or "").lower(), "top")


class Outfit(db.Model):
    __tablename__ = "outfits"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)

    name: Mapped[str] = mapped_column(String(120), default="Suggested Outfit")
    weather_context: Mapped[dict] = mapped_column(JSON, default=dict)
    occasion: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    # Section 8 score of the winning combination (breakdown is in the generate response).
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    # Latest feedback only: generated -> accepted / rejected / worn. The full
    # history is the outfit_feedback log.
    status: Mapped[str] = mapped_column(String(20), default="generated", index=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    feedback_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="outfits")
    pieces = relationship("OutfitItem", back_populates="outfit", cascade="all, delete-orphan", lazy="selectin")
    feedback = relationship("OutfitFeedback", back_populates="outfit", cascade="all, delete-orphan")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)

    def ordered_pieces(self) -> List["OutfitItem"]:
        rank = {slot: i for i, slot in enumerate(SLOT_ORDER)}
        return sorted(self.pieces, key=lambda p: rank.get(p.slot, len(SLOT_ORDER)))

    @property
    def item_ids(self) -> List[str]:
        return [p.item_id for p in self.ordered_pieces()]

    def to_dict(self, items_lookup: Optional[dict] = None) -> dict:
        resolved_items = []
        for piece in self.ordered_pieces():
            if items_lookup and piece.item_id in items_lookup:
                resolved_items.append({**items_lookup[piece.item_id], "slot": piece.slot})

        return {
            "id": self.id,
            "user_id": self.user_id,
            "name": self.name,
            "item_ids": self.item_ids,
            "items": resolved_items,
            "score": self.score,
            "weather_context": self.weather_context or {},
            "occasion": self.occasion,
            "status": self.status,
            "is_favorite": self.is_favorite,
            "feedback_notes": self.feedback_notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class OutfitItem(db.Model):
    """One garment in an outfit, with the slot it fills (replaces outfits.item_ids)."""
    __tablename__ = "outfit_items"

    outfit_id: Mapped[str] = mapped_column(String(36), ForeignKey("outfits.id", ondelete="CASCADE"), primary_key=True)
    item_id: Mapped[str] = mapped_column(String(36), ForeignKey("items.id", ondelete="CASCADE"), primary_key=True, index=True)
    slot: Mapped[str] = mapped_column(String(20), nullable=False)

    outfit = relationship("Outfit", back_populates="pieces")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)


class OutfitFeedback(db.Model):
    """Append-only feedback log. The unique (outfit_id, action) constraint makes
    a retried request a no-op (CLAUDE.md section 6: idempotent per outfit and action)."""
    __tablename__ = "outfit_feedback"
    __table_args__ = (
        UniqueConstraint("outfit_id", "action", name="uq_outfit_feedback_outfit_action"),
        Index("ix_outfit_feedback_user_action", "user_id", "action"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    outfit_id: Mapped[str] = mapped_column(String(36), ForeignKey("outfits.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    action: Mapped[str] = mapped_column(String(10), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now)

    outfit = relationship("Outfit", back_populates="feedback")

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
```

- [ ] **Step 5: Create `app/models/preference.py`**

```python
from datetime import datetime, timezone
from typing import Any, List

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import EmbeddingVector, db


def utc_now():
    return datetime.now(timezone.utc)


class UserPreferenceVector(db.Model):
    """The user's taste vector (CLAUDE.md section 8): the normalized weighted mean
    of the embeddings of accepted (1.0) and worn (1.5) items. No row = cold start."""
    __tablename__ = "user_preference_vector"

    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    vector: Mapped[List[float]] = mapped_column(EmbeddingVector(512), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
```

- [ ] **Step 6: Create `app/core/migrations.py`**

```python
"""Schema steps that create_all() cannot do by itself."""
import json
import uuid
from datetime import datetime, timezone
from typing import List

from sqlalchemy import inspect, text

from app.models.outfit import slot_for_category

LEGACY_STATUS_TO_ACTION = {"accepted": "accept", "rejected": "reject", "worn": "worn"}


def migrate_outfit_item_ids(conn, logger) -> List[str]:
    """Copy the old outfits.item_ids JSON list into outfit_items (and the old
    status into outfit_feedback), then drop the column. Runs once: afterwards
    the column is gone. Returns the users whose preference vector to compute."""
    inspector = inspect(conn)
    if "outfits" not in inspector.get_table_names():
        return []
    if "item_ids" not in {c["name"] for c in inspector.get_columns("outfits")}:
        return []

    owners = {
        row.id: (row.user_id, row.category)
        for row in conn.execute(text("SELECT id, user_id, category FROM items"))
    }
    rows = conn.execute(text(
        "SELECT id, user_id, item_ids, status, created_at, updated_at FROM outfits"
    )).fetchall()

    refresh, pieces, feedback = set(), 0, 0
    for row in rows:
        ids = row.item_ids
        if isinstance(ids, str):
            try:
                ids = json.loads(ids or "[]")
            except ValueError:
                ids = []
        seen = set()
        for item_id in ids or []:
            owner = owners.get(item_id)
            # Skip deleted items, other users' items (IDOR) and duplicates.
            if owner is None or owner[0] != row.user_id or item_id in seen:
                continue
            seen.add(item_id)
            conn.execute(
                text("INSERT INTO outfit_items (outfit_id, item_id, slot) VALUES (:o, :i, :s)"),
                {"o": row.id, "i": item_id, "s": slot_for_category(owner[1])},
            )
            pieces += 1

        action = LEGACY_STATUS_TO_ACTION.get(row.status)
        if action:
            conn.execute(
                text("INSERT INTO outfit_feedback (id, outfit_id, user_id, action, created_at) "
                     "VALUES (:id, :o, :u, :a, :t)"),
                {"id": str(uuid.uuid4()), "o": row.id, "u": row.user_id, "a": action,
                 "t": row.updated_at or row.created_at or datetime.now(timezone.utc)},
            )
            feedback += 1
            if action in ("accept", "worn"):
                refresh.add(row.user_id)

    conn.exec_driver_sql("ALTER TABLE outfits DROP COLUMN item_ids")
    logger.info(f"Schema: moved {len(rows)} outfits to outfit_items ({pieces} pieces, "
                f"{feedback} feedback rows) and dropped outfits.item_ids")
    return sorted(refresh)


def ensure_vector_index(conn, logger) -> None:
    """Postgres only: HNSW index for the cosine-distance candidate search."""
    col_type = conn.execute(text(
        "SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a "
        "WHERE a.attrelid = 'items'::regclass AND a.attname = 'embedding'"
    )).scalar()
    if not col_type or not col_type.startswith("vector"):
        logger.warning("Schema: items.embedding is not a pgvector column; skipping the HNSW index.")
        return
    conn.exec_driver_sql(
        "CREATE INDEX IF NOT EXISTS items_embedding_hnsw ON items USING hnsw (embedding vector_cosine_ops)"
    )
```

- [ ] **Step 7: Wire it into `create_app` in `app/__init__.py`.** Replace the block from `if "postgresql" in app.config...` to the end of the `with app.app_context():` block with:

```python
        # Every model must be imported before create_all() reads the metadata.
        from app.models import outfit as _outfit_models, preference as _preference_models  # noqa: F401
        from app.core.migrations import ensure_vector_index, migrate_outfit_item_ids

        if "postgresql" in app.config.get("SQLALCHEMY_DATABASE_URI", ""):
            # Several processes start at once (gunicorn workers, the Celery worker)
            # and all run this on an empty database. A transaction-level advisory
            # lock makes them take turns, so only the first one creates the
            # pgvector extension and the tables; the rest find them already there.
            from sqlalchemy import text
            with db.engine.begin() as conn:
                conn.execute(text("SELECT pg_advisory_xact_lock(724011)"))
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
                db.metadata.create_all(bind=conn)
                _add_missing_columns(conn, app.logger)
                migrated_users = migrate_outfit_item_ids(conn, app.logger)
                ensure_vector_index(conn, app.logger)
        else:
            db.create_all()
            with db.engine.begin() as conn:
                _add_missing_columns(conn, app.logger)
                migrated_users = migrate_outfit_item_ids(conn, app.logger)
```

(Task 2 adds the preference recompute for `migrated_users`.)

- [ ] **Step 8: `/generate` writes pieces.** In `app/api/outfits.py`, import `OutfitItem, slot_for_category` from `app.models.outfit` and replace the `outfit = Outfit(...)` construction with:

```python
    pieces = Item.query.filter(Item.id.in_(result.get("item_ids", [])), Item.user_id == g.user_id).all()
    outfit = Outfit(
        user_id=g.user_id,
        name=result.get("name", "Generated Outfit"),
        weather_context=weather_dict,
        occasion=result.get("occasion", "casual"),
        status="generated",
    )
    for piece in pieces:
        outfit.pieces.append(OutfitItem(item_id=piece.id, slot=slot_for_category(piece.category)))
```

- [ ] **Step 9: Delete cleanup.** The dev SQLite database runs without `PRAGMA foreign_keys`, so delete explicitly.

In `app/api/items.py::delete_item`, before `db.session.delete(item)`:

```python
    # Remove the garment from past outfits (explicit: SQLite does not enforce FK cascades here).
    OutfitItem.query.filter_by(item_id=item.id).delete(synchronize_session=False)
```

(import `from app.models.outfit import OutfitItem`). In `app/api/users.py::delete_account`, before `db.session.delete(user)`:

```python
    outfit_ids = [row.id for row in Outfit.query.with_entities(Outfit.id).filter_by(user_id=user_id)]
    if outfit_ids:
        OutfitItem.query.filter(OutfitItem.outfit_id.in_(outfit_ids)).delete(synchronize_session=False)
    OutfitFeedback.query.filter_by(user_id=user_id).delete(synchronize_session=False)
    UserPreferenceVector.query.filter_by(user_id=user_id).delete(synchronize_session=False)
```

(imports `from app.models.outfit import Outfit, OutfitFeedback, OutfitItem` and `from app.models.preference import UserPreferenceVector`).

- [ ] **Step 10: Run the new tests and the full suite**

Run: `.venv/Scripts/python -m pytest -q`
Expected: all pass (93 old + 5 new).

- [ ] **Step 11: Commit**

```bash
git add backend/app/models backend/app/core/migrations.py backend/app/__init__.py backend/app/api backend/tests
git commit -m "feat(outfits): outfit_items, outfit_feedback and preference tables; migrate item_ids"
```

---

### Task 2: Shared dispatcher and the preference vector

**Files:**
- Create: `backend/app/services/vectors.py`, `backend/app/tasks/dispatch.py`, `backend/app/tasks/preference.py`
- Modify: `backend/app/tasks/cv_pipeline.py`, `backend/app/tasks/celery_app.py`, `backend/app/__init__.py`
- Test: `backend/tests/test_preference.py`

**Interfaces:**
- Consumes: Task 1 models.
- Produces: `l2_normalize(vec) -> list | None`, `weighted_mean(pairs: iterable[(weight, vec)]) -> list | None`, `cosine(a, b) -> float | None`; `dispatch(celery_task, local_fn, *args, app=None, label="task") -> "inline" | "celery" | "thread"` (calls `local_fn(*args, app)`); `recompute_preference_vector(user_id) -> list | None`; `dispatch_preference_update(user_id, app=None) -> str`.

- [ ] **Step 1: Write the failing tests** in `tests/test_preference.py`

```python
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
```

- [ ] **Step 2: Run them to see them fail**

Run: `.venv/Scripts/python -m pytest tests/test_preference.py -q`
Expected: `ModuleNotFoundError: No module named 'app.tasks.dispatch'`.

- [ ] **Step 3: Create `app/services/vectors.py`**

```python
"""Small vector helpers shared by the engine and the preference task."""
import math
from typing import Iterable, List, Optional, Sequence, Tuple


def l2_normalize(vec: Sequence[float]) -> Optional[List[float]]:
    norm = math.sqrt(sum(x * x for x in vec))
    if norm == 0:
        return None
    return [x / norm for x in vec]


def weighted_mean(pairs: Iterable[Tuple[float, Optional[Sequence[float]]]]) -> Optional[List[float]]:
    """Weighted mean of vectors; skips empty vectors and ones of another length."""
    total, acc = 0.0, None
    for weight, vec in pairs:
        if not vec:
            continue
        if acc is None:
            acc = [0.0] * len(vec)
        if len(vec) != len(acc):
            continue
        for i, x in enumerate(vec):
            acc[i] += weight * x
        total += weight
    if acc is None or total == 0:
        return None
    return [a / total for a in acc]


def cosine(a: Optional[Sequence[float]], b: Optional[Sequence[float]]) -> Optional[float]:
    """Cosine similarity in [-1, 1], or None when it is undefined."""
    if not a or not b or len(a) != len(b):
        return None
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(x * x for x in b))
    if na == 0 or nb == 0:
        return None
    return sum(x * y for x, y in zip(a, b)) / (na * nb)
```

- [ ] **Step 4: Create `app/tasks/dispatch.py`**

```python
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
```

- [ ] **Step 5: Use it in `app/tasks/cv_pipeline.py`.** Delete `from concurrent.futures import ThreadPoolExecutor` and `local_thread_pool = ThreadPoolExecutor(max_workers=3)`, add `from app.tasks.dispatch import dispatch`, and replace the body of `dispatch_cv_pipeline` with:

```python
def dispatch_cv_pipeline(job_id: str, item_id: str, app=None):
    """Queue the CV pipeline (Celery), or run it in the local pool / inline under tests."""
    dispatch(process_garment_task, execute_cv_pipeline, job_id, item_id, app=app, label="CV")
```

- [ ] **Step 6: Create `app/tasks/preference.py`**

```python
"""Preference (taste) vector update, always run in the background (CLAUDE.md
section 8). It is recomputed from the whole feedback log, so running it twice
gives the same answer and deleted items drop out."""
import logging
from datetime import datetime, timezone
from typing import List, Optional

from app.services.vectors import l2_normalize, weighted_mean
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
        db.session.query(OutfitFeedback.action, Item.embedding)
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
    mean = weighted_mean((ACTION_WEIGHTS[action], emb) for action, emb in rows)
    vector = l2_normalize(mean) if mean else None

    existing = db.session.get(UserPreferenceVector, user_id)
    if vector is None:
        if existing is not None:
            db.session.delete(existing)
    elif existing is None:
        db.session.add(UserPreferenceVector(user_id=user_id, vector=vector))
    else:
        existing.vector = vector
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
```

- [ ] **Step 7: Register the task module and the startup recompute.** In `app/tasks/celery_app.py` change `include=["app.tasks.cv_pipeline"]` to `include=["app.tasks.cv_pipeline", "app.tasks.preference"]`. In `app/__init__.py`, after the `if/else` schema block (still inside `with app.app_context():`):

```python
        if migrated_users:
            from app.tasks.preference import recompute_preference_vector
            for migrated_user in migrated_users:
                recompute_preference_vector(migrated_user)
```

- [ ] **Step 8: Run the full suite**

Run: `.venv/Scripts/python -m pytest -q`
Expected: all pass.

- [ ] **Step 9: Commit**

```bash
git add backend/app/services/vectors.py backend/app/tasks backend/app/__init__.py backend/tests/test_preference.py
git commit -m "feat(preference): async preference-vector recompute; shared task dispatcher"
```

---

### Task 3: Feedback to contract

**Files:**
- Modify: `backend/app/schemas/outfit.py`, `backend/app/api/outfits.py` (`submit_feedback`), `backend/app/api/items.py` (`delete_item`), `backend/tests/test_outfits.py`, `frontend/src/lib/api.js`
- Test: `backend/tests/test_feedback.py`

**Interfaces:**
- Consumes: `OutfitFeedback`, `ACTION_TO_STATUS` (Task 1); `dispatch_preference_update(user_id)` (Task 2).
- Produces: `POST /api/outfits/<id>/feedback` → `200 {message, duplicate: bool, outfit}`.

- [ ] **Step 1: Write the failing tests** in `tests/test_feedback.py`

```python
import pytest

import app.api.items as items_api
import app.api.outfits as outfits_api
from app.models.base import db
from app.models.item import Item
from app.models.outfit import Outfit, OutfitFeedback
from app.models.user import User
from tests.conftest import make_item, make_outfit


@pytest.fixture
def dispatched(monkeypatch):
    calls = []
    monkeypatch.setattr(outfits_api, "dispatch_preference_update", lambda user_id: calls.append(user_id))
    monkeypatch.setattr(items_api, "dispatch_preference_update", lambda user_id: calls.append(user_id))
    return calls


def user_for(email="testuser@fittr.dev"):
    return User.query.filter_by(email=email).one()


def outfit_for(user):
    top = make_item(user, "upperwear")
    bottom = make_item(user, "lowerwear")
    return make_outfit(user, [top, bottom]), top, bottom


def post(client, headers, outfit_id, body):
    return client.post(f"/api/outfits/{outfit_id}/feedback", headers=headers, json=body)


def test_accept_is_logged_and_queues_a_preference_update(client, auth_headers, dispatched):
    user = user_for()
    outfit, _, _ = outfit_for(user)
    res = post(client, auth_headers, outfit.id, {"action": "accept"})
    assert res.status_code == 200
    body = res.get_json()
    assert body["outfit"]["status"] == "accepted"
    assert body["duplicate"] is False
    assert [f.action for f in OutfitFeedback.query.filter_by(outfit_id=outfit.id)] == ["accept"]
    assert dispatched == [user.id]


def test_reject_does_not_touch_the_preference_vector(client, auth_headers, dispatched):
    outfit, _, _ = outfit_for(user_for())
    res = post(client, auth_headers, outfit.id, {"action": "reject"})
    assert res.get_json()["outfit"]["status"] == "rejected"
    assert dispatched == []


@pytest.mark.parametrize("body", [{"status": "accepted"}, {"action": "love"}, {}])
def test_bodies_outside_the_contract_are_rejected(client, auth_headers, dispatched, body):
    outfit, _, _ = outfit_for(user_for())
    res = post(client, auth_headers, outfit.id, body)
    assert res.status_code == 422
    assert res.get_json()["error"]["code"] == "VALIDATION_ERROR"
    assert OutfitFeedback.query.count() == 0


def test_a_retried_worn_counts_once(client, auth_headers, dispatched):
    user = user_for()
    outfit, top, bottom = outfit_for(user)
    first = post(client, auth_headers, outfit.id, {"action": "worn"})
    second = post(client, auth_headers, outfit.id, {"action": "worn"})
    assert first.status_code == second.status_code == 200
    assert second.get_json()["duplicate"] is True
    db.session.expire_all()
    assert db.session.get(Item, top.id).wear_count == 1
    assert db.session.get(Item, bottom.id).wear_count == 1
    assert OutfitFeedback.query.filter_by(outfit_id=outfit.id, action="worn").count() == 1
    assert dispatched == [user.id]


def test_latest_action_sets_the_status(client, auth_headers, dispatched):
    outfit, _, _ = outfit_for(user_for())
    post(client, auth_headers, outfit.id, {"action": "accept"})
    res = post(client, auth_headers, outfit.id, {"action": "reject"})
    assert res.get_json()["outfit"]["status"] == "rejected"
    assert OutfitFeedback.query.filter_by(outfit_id=outfit.id).count() == 2


def test_another_users_outfit_is_404(client, make_auth_headers, dispatched):
    make_auth_headers("a@fittr.dev")
    b_headers = make_auth_headers("b@fittr.dev")
    outfit, _, _ = outfit_for(user_for("a@fittr.dev"))
    assert post(client, b_headers, outfit.id, {"action": "accept"}).status_code == 404
    assert client.get(f"/api/outfits/{outfit.id}", headers=b_headers).status_code == 404
    assert OutfitFeedback.query.count() == 0
    assert dispatched == []


def test_deleting_an_item_queues_a_preference_update(client, auth_headers, dispatched):
    user = user_for()
    outfit, top, bottom = outfit_for(user)
    assert client.delete(f"/api/items/{top.id}", headers=auth_headers).status_code == 200
    db.session.expire_all()
    assert db.session.get(Outfit, outfit.id).item_ids == [bottom.id]
    assert dispatched == [user.id]
```

- [ ] **Step 2: Run them to see them fail**

Run: `.venv/Scripts/python -m pytest tests/test_feedback.py -q`
Expected: failures (`AttributeError: ... has no attribute 'dispatch_preference_update'`).

- [ ] **Step 3: Schema.** In `app/schemas/outfit.py` add `Literal` to the typing import and replace `OutfitFeedbackSchema`:

```python
class OutfitFeedbackSchema(BaseModel):
    # CLAUDE.md section 6: {action: "accept" | "reject" | "worn"}.
    action: Literal["accept", "reject", "worn"]
    feedback_notes: Optional[str] = Field(None, max_length=1000)
```

- [ ] **Step 4: Endpoint.** In `app/api/outfits.py` add imports `from sqlalchemy.exc import IntegrityError`, `from app.models.outfit import ACTION_TO_STATUS, OutfitFeedback` and `from app.tasks.preference import dispatch_preference_update`, then replace `submit_feedback`:

```python
@outfits_bp.route("/<outfit_id>/feedback", methods=["POST"])
@jwt_required
@validate_request(OutfitFeedbackSchema)
def submit_feedback(outfit_id: str, validated_data: OutfitFeedbackSchema):
    """
    Appends accept / reject / worn to the outfit_feedback log. Idempotent per
    (outfit, action): a retry changes nothing. Accept and worn queue an async
    preference-vector update; reject only feeds the rejected-pair penalty.
    """
    outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
    if not outfit:
        return jsonify({"error": {"code": "OUTFIT_NOT_FOUND", "message": "Outfit record not found."}}), 404

    action = validated_data.action
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=g.user_id, action=action))
    try:
        db.session.flush()
    except IntegrityError:
        # Already recorded (network retry or double tap): a no-op.
        db.session.rollback()
        outfit = Outfit.query.filter_by(id=outfit_id, user_id=g.user_id).first()
        return jsonify({
            "message": f"Outfit already marked as {ACTION_TO_STATUS[action]}.",
            "duplicate": True,
            "outfit": outfit.to_dict(items_lookup=build_items_lookup(outfit.item_ids, g.user_id)),
        }), 200

    outfit.status = ACTION_TO_STATUS[action]
    if validated_data.feedback_notes:
        outfit.feedback_notes = validated_data.feedback_notes

    if action == "worn" and outfit.item_ids:
        from datetime import datetime, timezone
        now_ts = datetime.now(timezone.utc)
        for itm in Item.query.filter(Item.id.in_(outfit.item_ids), Item.user_id == g.user_id).all():
            itm.wear_count = (itm.wear_count or 0) + 1
            itm.last_worn_at = now_ts

    db.session.commit()
    audit_log("outfit_feedback_recorded", g.user_id, {
        "outfit_id": outfit.id, "action": action, "items": outfit.item_ids,
    })
    if action in ("accept", "worn"):
        dispatch_preference_update(g.user_id)

    return jsonify({
        "message": f"Outfit marked as {outfit.status}.",
        "duplicate": False,
        "outfit": outfit.to_dict(items_lookup=build_items_lookup(outfit.item_ids, g.user_id)),
    }), 200
```

- [ ] **Step 5: Item delete queues a recompute.** In `app/api/items.py` add `from app.tasks.preference import dispatch_preference_update` and, after `audit_log("item_deleted", ...)`:

```python
    # The deleted garment must leave the taste vector too.
    dispatch_preference_update(g.user_id)
```

- [ ] **Step 6: Update the old test.** In `tests/test_outfits.py::test_outfit_generation_and_feedback`, change the feedback body to `{"action": "worn", "feedback_notes": "Very comfortable pairing"}`.

- [ ] **Step 7: Run the full suite**

Run: `.venv/Scripts/python -m pytest -q`
Expected: all pass.

- [ ] **Step 8: Commit the backend**

```bash
git add backend/app/schemas/outfit.py backend/app/api backend/tests
git commit -m "feat(outfits): feedback takes {action}, logs it idempotently, queues the vector update"
```

- [ ] **Step 9: Frontend.** In `frontend/src/lib/api.js`, above `export const outfitsApi`, add:

```js
// The API takes an action (accept / reject / worn); the pages track the
// resulting outfit status (accepted / rejected / worn).
const FEEDBACK_ACTION = { accepted: "accept", rejected: "reject", worn: "worn" };
```

and change `submitFeedback` to:

```js
  submitFeedback: (id, status, feedback_notes = "") =>
    apiRequest(`/api/outfits/${id}/feedback`, {
      method: "POST",
      body: JSON.stringify({ action: FEEDBACK_ACTION[status] ?? status, feedback_notes }),
    }),
```

- [ ] **Step 10: Build and commit**

Run: `cd frontend && npm run build`
Expected: build succeeds.

```bash
git add frontend/src/lib/api.js
git commit -m "feat(frontend): send feedback as {action}"
```

---

### Task 4: The section 8 engine

**Files:**
- Create: `backend/app/services/candidates.py`
- Modify: `backend/app/services/ai_engine.py`, `backend/app/api/outfits.py` (`generate_outfit`), `backend/app/schemas/outfit.py`, `frontend/src/lib/api.js`, `frontend/src/pages/roulette/index.js`
- Test: `backend/tests/test_recommender.py`

**Interfaces:**
- Consumes: Task 1 models and `slot_for_category`; `cosine`, `l2_normalize`, `weighted_mean` (Task 2).
- Produces: `K_PER_SLOT = 8`; `resolve_preference_vector(user_id, items) -> (vec | None, cold_start: bool)`; `top_k_for_slot(user_id, items, preference, style=None, k=8) -> list[Item]`; `weather_fit(item, temp_c, is_raining) -> float`; `color_harmony_with_rule(colors) -> (float, str)`; `rejected_pair_weights(user_id, now) -> dict[frozenset, float]`; `ai_engine.generate_outfit(user_id, weather, occasion="casual", now=None) -> dict | None` with keys `name`, `pieces` (list of `(Item, slot)`), `score`, `metrics`, `occasion`.

- [ ] **Step 1: Write the failing tests** in `tests/test_recommender.py`

```python
from datetime import datetime, timedelta, timezone

import pytest

from app.models.base import db
from app.models.outfit import OutfitFeedback
from app.models.preference import UserPreferenceVector
from app.models.user import User
from app.services import candidates
from app.services.ai_engine import ai_engine, color_harmony_with_rule, rejected_pair_weights, weather_fit
from tests.conftest import make_item, make_outfit, make_user, unit

NOW = datetime.now(timezone.utc)


def weather(t=22.0, raining=False):
    return {"temperature": t, "is_raining": raining}


def by_slot(result):
    return {slot: item for item, slot in result["pieces"]}


def piece_ids(result):
    return {item.id for item, _ in result["pieces"]}


def save(user, result, created_at=None):
    return make_outfit(user, [item for item, _ in result["pieces"]], created_at=created_at)


def reject(outfit, created_at):
    db.session.add(OutfitFeedback(outfit_id=outfit.id, user_id=outfit.user_id, action="reject", created_at=created_at))
    db.session.commit()


def test_weather_fit_is_best_in_the_middle_of_the_range(app):
    user = make_user()
    item = make_item(user, "upperwear", lo=10, hi=30)
    assert weather_fit(item, 20, False) == pytest.approx(1.0)
    assert weather_fit(item, 10, False) == pytest.approx(0.7)
    assert weather_fit(item, 5, False) == pytest.approx(0.3)
    suede = make_item(user, "upperwear", lo=10, hi=30, rain_safe=False)
    assert weather_fit(suede, 20, True) == pytest.approx(0.65)


def test_filter_keeps_items_that_suit_the_temperature(app):
    user = make_user()
    make_item(user, "upperwear", lo=25, hi=40)
    knit = make_item(user, "upperwear", lo=0, hi=20)
    make_item(user, "lowerwear", lo=0, hi=40)
    result = ai_engine.generate_outfit(user.id, weather(12))
    assert by_slot(result)["top"].id == knit.id
    assert result["metrics"]["relaxed_slots"] == []


def test_rain_drops_items_that_are_not_rain_safe(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    make_item(user, "footwear", rain_safe=False)
    boots = make_item(user, "footwear", rain_safe=True)
    result = ai_engine.generate_outfit(user.id, weather(20, raining=True))
    assert by_slot(result)["footwear"].id == boots.id


def test_an_empty_required_slot_is_relaxed_and_reported(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    suede = make_item(user, "footwear", rain_safe=False)
    result = ai_engine.generate_outfit(user.id, weather(20, raining=True))
    assert by_slot(result)["footwear"].id == suede.id
    assert result["metrics"]["relaxed_slots"] == ["footwear"]


def test_outerwear_is_required_below_14(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    make_item(user, "outerwear", lo=0, hi=18)
    assert "outerwear" in by_slot(ai_engine.generate_outfit(user.id, weather(10)))


def test_outerwear_is_left_out_above_26(app):
    user = make_user()
    make_item(user, "upperwear", lo=10, hi=40)
    make_item(user, "lowerwear", lo=10, hi=40)
    make_item(user, "outerwear", lo=0, hi=40)
    assert "outerwear" not in by_slot(ai_engine.generate_outfit(user.id, weather(28)))


def test_needs_a_top_and_a_bottom(app):
    user = make_user()
    make_item(user, "upperwear")
    make_item(user, "footwear")
    assert ai_engine.generate_outfit(user.id, weather()) is None


def test_score_is_the_section_8_formula(app):
    user = make_user()
    make_item(user, "upperwear", color="navy", emb=unit(0))
    make_item(user, "lowerwear", color="tan", emb=unit(1))
    make_item(user, "footwear", color="brown", emb=unit(0))
    m = ai_engine.generate_outfit(user.id, weather(20))["metrics"]
    expected = (0.40 * m["color_harmony"] + 0.30 * m["weather_fit"] + 0.30 * m["preference_similarity"]
                - m["rejected_pair_penalty"] - m["recent_penalty"])
    assert m["score"] == pytest.approx(expected, abs=0.002)
    assert {"color_rule", "cold_start", "relaxed_slots", "combinations_scored"} <= set(m)


def test_mixing_again_gives_the_next_best_outfit(app):
    user = make_user()
    for _ in range(2):
        make_item(user, "upperwear")
        make_item(user, "lowerwear")
    first = ai_engine.generate_outfit(user.id, weather(20))
    save(user, first)
    second = ai_engine.generate_outfit(user.id, weather(20))
    assert piece_ids(second) != piece_ids(first)
    assert second["metrics"]["recent_penalty"] < 0.30


def test_outfits_older_than_a_day_are_not_recent(app):
    user = make_user()
    for _ in range(2):
        make_item(user, "upperwear")
        make_item(user, "lowerwear")
    first = ai_engine.generate_outfit(user.id, weather(20))
    save(user, first, created_at=NOW - timedelta(days=2))
    second = ai_engine.generate_outfit(user.id, weather(20))
    assert piece_ids(second) == piece_ids(first)
    assert second["metrics"]["recent_penalty"] == 0


def test_rejected_pairs_are_avoided(app):
    user = make_user()
    a = make_item(user, "upperwear")
    b = make_item(user, "upperwear")
    c = make_item(user, "lowerwear")
    reject(make_outfit(user, [a, c], created_at=NOW - timedelta(days=2)), NOW - timedelta(days=2))
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert by_slot(result)["top"].id == b.id
    assert result["metrics"]["rejected_pair_penalty"] == 0


def test_rejected_pair_penalty_halves_every_30_days(app):
    user = make_user()
    a = make_item(user, "upperwear")
    c = make_item(user, "lowerwear")
    reject(make_outfit(user, [a, c], created_at=NOW - timedelta(days=30)), NOW - timedelta(days=30))
    assert rejected_pair_weights(user.id, NOW)[frozenset((a.id, c.id))] == pytest.approx(0.25, abs=0.01)


def test_cold_start_prefers_items_near_the_wardrobe_mean(app):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    make_item(user, "upperwear", emb=unit(1))
    make_item(user, "lowerwear", emb=unit(0))
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert by_slot(result)["top"].id == a.id
    assert result["metrics"]["cold_start"] is True


def test_a_stored_preference_vector_steers_the_pick(app):
    user = make_user()
    make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "upperwear", emb=unit(1))
    make_item(user, "lowerwear", emb=unit(0))
    db.session.add(UserPreferenceVector(user_id=user.id, vector=unit(1)))
    db.session.commit()
    result = ai_engine.generate_outfit(user.id, weather(20))
    assert by_slot(result)["top"].id == b.id
    assert result["metrics"]["cold_start"] is False


def test_candidates_are_capped_at_8_per_slot(app):
    user = make_user()
    for _ in range(10):
        make_item(user, "upperwear")
    make_item(user, "lowerwear")
    m = ai_engine.generate_outfit(user.id, weather(20))["metrics"]
    assert m["candidates_per_slot"]["top"] == 8
    assert m["combinations_scored"] == 8


def test_onboarding_style_breaks_ties(app):
    user = make_user(style="streetwear")
    make_item(user, "upperwear")
    street = make_item(user, "upperwear", tags=["streetwear"])
    make_item(user, "lowerwear")
    assert by_slot(ai_engine.generate_outfit(user.id, weather(20)))["top"].id == street.id


def test_postgres_path_ranks_by_pgvector_distance(app, monkeypatch):
    user = make_user()
    a = make_item(user, "upperwear", emb=unit(0))
    b = make_item(user, "upperwear", emb=unit(1))
    c = make_item(user, "upperwear", emb=unit(2))
    monkeypatch.setattr(candidates, "_use_pgvector", lambda: True)
    monkeypatch.setattr(candidates, "_pgvector_distances",
                        lambda user_id, ids, pref, k: {c.id: 0.1, a.id: 0.2})
    ranked = candidates.top_k_for_slot(user.id, [a, b, c], unit(0))
    assert [it.id for it in ranked] == [c.id, a.id]


def test_color_rule_is_named():
    assert color_harmony_with_rule(["black", "black"]) == (0.92, "monochrome")
    assert color_harmony_with_rule(["brown", "tan"]) == (0.90, "tonal")
    assert color_harmony_with_rule(["red", "purple", "orange"])[1] == "clash"


def test_generate_endpoint_returns_score_and_breakdown(client, auth_headers):
    user = User.query.filter_by(email="testuser@fittr.dev").one()
    make_item(user, "upperwear")
    make_item(user, "lowerwear")
    res = client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 1.0, "lon": 2.0})
    assert res.status_code == 201
    outfit = res.get_json()["outfit"]
    assert outfit["score"] == outfit["metrics"]["score"]
    assert {i["slot"] for i in outfit["items"]} == {"top", "bottom"}
```

- [ ] **Step 2: Run them to see them fail**

Run: `.venv/Scripts/python -m pytest tests/test_recommender.py -q`
Expected: `ImportError: cannot import name 'color_harmony_with_rule'`.

- [ ] **Step 3: Create `app/services/candidates.py`**

```python
"""
Step 2 of the section 8 engine: per-slot candidate search by cosine distance to
the user's preference vector. On Postgres this is a pgvector query
(`ORDER BY embedding <=> :p LIMIT 8`); on the dev SQLite database the same
ranking is computed in Python, so the API behaves the same (CLAUDE.md section 4).
"""
import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional, Sequence, Tuple

from sqlalchemy import text

from app.models.base import db
from app.models.item import Item
from app.models.preference import UserPreferenceVector
from app.services.vectors import cosine, l2_normalize, weighted_mean

logger = logging.getLogger("fittr.candidates")

K_PER_SLOT = 8
_iterative_scan_supported: Optional[bool] = None


def resolve_preference_vector(user_id: str, items: Sequence[Item]) -> Tuple[Optional[List[float]], bool]:
    """The stored taste vector, else (cold start) the mean of the user's item
    embeddings. Returns (vector or None, cold_start)."""
    row = db.session.get(UserPreferenceVector, user_id)
    if row is not None and row.vector:
        vec = l2_normalize(row.vector)
        if vec:
            return vec, False
    mean = weighted_mean((1.0, it.embedding) for it in items if it.embedding)
    return (l2_normalize(mean) if mean else None), True


def _style_match(item: Item, style: Optional[str]) -> bool:
    if not style:
        return False
    wanted = style.lower().strip()
    return any(wanted == str(tag).lower().strip() for tag in (item.style_tags or []))


def _timestamp(item: Item) -> float:
    created = item.created_at
    if created is None:
        return 0.0
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return created.timestamp()


def _use_pgvector() -> bool:
    return db.engine.dialect.name == "postgresql"


def _version_at_least(version: Optional[str], minimum: Tuple[int, int]) -> bool:
    try:
        parts = tuple(int(p) for p in (version or "").split(".")[:2])
    except ValueError:
        return False
    return parts >= minimum


def _enable_iterative_scan() -> None:
    """An HNSW scan filters after the index, so a per-user query could come back
    short. pgvector 0.8+ can keep scanning until LIMIT is filled."""
    global _iterative_scan_supported
    if _iterative_scan_supported is None:
        version = db.session.execute(text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")).scalar()
        _iterative_scan_supported = _version_at_least(version, (0, 8))
    if _iterative_scan_supported:
        db.session.execute(text("SET LOCAL hnsw.iterative_scan = strict_order"))


def _pgvector_distances(user_id: str, item_ids: List[str], preference: List[float], k: int) -> Dict[str, float]:
    if not item_ids:
        return {}
    _enable_iterative_scan()
    literal = "[" + ",".join(f"{x:.8f}" for x in preference) + "]"
    rows = db.session.execute(text(
        "SELECT id, embedding <=> CAST(:p AS vector) AS distance FROM items "
        "WHERE user_id = :u AND id = ANY(:ids) AND embedding IS NOT NULL "
        "ORDER BY embedding <=> CAST(:p AS vector) LIMIT :k"
    ), {"p": literal, "u": user_id, "ids": list(item_ids), "k": k}).all()
    return {row.id: float(row.distance) for row in rows}


def _python_distances(items: Sequence[Item], preference: List[float], k: int) -> Dict[str, float]:
    scored = []
    for item in items:
        sim = cosine(item.embedding, preference)
        if sim is not None:
            scored.append((1.0 - sim, item.id))
    scored.sort()
    return {item_id: distance for distance, item_id in scored[:k]}


def top_k_for_slot(user_id: str, items: Sequence[Item], preference: Optional[List[float]],
                   style: Optional[str] = None, k: int = K_PER_SLOT) -> List[Item]:
    """The k items (already weather-filtered, one slot) closest to the preference
    vector. Ties go to the onboarding style. Items without an embedding yet fill
    any places left, style match then newest first."""
    with_emb = [it for it in items if it.embedding]
    without = [it for it in items if not it.embedding]
    fallback_key = lambda it: (not _style_match(it, style), -_timestamp(it))  # noqa: E731

    if preference is None:
        ranked = sorted(with_emb, key=fallback_key)
    else:
        if _use_pgvector():
            distances = _pgvector_distances(user_id, [it.id for it in with_emb], preference, k)
        else:
            distances = _python_distances(with_emb, preference, k)
        by_id = {it.id: it for it in with_emb}
        ranked = sorted(
            (by_id[item_id] for item_id in distances if item_id in by_id),
            key=lambda it: (round(distances[it.id], 6), not _style_match(it, style)),
        )
    return (ranked + sorted(without, key=fallback_key))[:k]
```

- [ ] **Step 4: Rewrite the engine part of `app/services/ai_engine.py`.** Keep the color tables, `compute_feedback_decay`, `cosine_similarity`, and the static methods `calculate_weather_compatibility` (capsule planner) as they are. Replace the module docstring/imports, `calculate_color_harmony` and `generate_outfit`:

```python
"""
Outfit recommendation engine (CLAUDE.md section 8): a rule-based re-ranker on
top of pgvector similarity.

  1. weather filter       -> filter_by_weather()
  2. candidate search     -> app.services.candidates.top_k_for_slot()
  3. score combinations   -> score_combination()
  4. best + breakdown     -> OutfitRecommendationEngine.generate_outfit()

The weights and thresholds are hand-set; see
openspec/changes/archive/2026-12-06-recommender-to-spec/design.md, "Basis and limits".
"""
import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from itertools import combinations
from typing import Any, Dict, FrozenSet, List, Optional, Sequence, Tuple

from app.models.base import db
from app.models.item import Item
from app.models.outfit import Outfit, OutfitFeedback, OutfitItem, slot_for_category
from app.models.user import User
from app.services.candidates import resolve_preference_vector, top_k_for_slot
from app.services.vectors import cosine
```

(the color tables, `compute_feedback_decay` and `cosine_similarity` follow unchanged), then:

```python
W_COLOR, W_WEATHER, W_PREFERENCE = 0.40, 0.30, 0.30
OUTERWEAR_REQUIRED_BELOW_C = 14.0
OUTERWEAR_EXCLUDED_ABOVE_C = 26.0
DEFAULT_SUITABILITY = {"min_temp": 10, "max_temp": 30, "rain_safe": True}
PAIR_PENALTY = 0.5
PAIR_HALF_LIFE_DAYS = 30.0
PAIR_PENALTY_CAP = 0.5
RECENT_WEIGHT = 0.30
RECENT_WINDOW_HOURS = 24.0
RECENT_HALF_LIFE_HOURS = 6.0
RECENT_LOOKBACK = 20
SLOTS = ("top", "bottom", "footwear", "outerwear", "accessory")


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def color_harmony_with_rule(colors: Sequence[str]) -> Tuple[float, str]:
    """Color harmony score (0.1 to 1.0) and the name of the rule that drove it."""
    if not colors:
        return 0.5, "none"
    clean = [c.lower().strip() for c in colors if c]
    if len(clean) <= 1:
        return 0.88, "single"
    color_set = set(clean)
    if len(color_set) == 1:
        return 0.92, "monochrome"
    for fam in TONAL_FAMILIES:
        if color_set.issubset(fam):
            return 0.90, "tonal"

    score, rule = 0.55, None
    for group in SPLIT_COMPLEMENTARY_GROUPS:
        if group.issubset(color_set) or (len(color_set) >= 2 and color_set.issubset(group)):
            score += 0.38
            rule = rule or "split-complementary"
            break
    for group in TRIADIC_GROUPS:
        if group.issubset(color_set):
            score += 0.35
            rule = rule or "triadic"
            break
    for i in range(len(clean)):
        for j in range(i + 1, len(clean)):
            if (clean[i], clean[j]) in COMPLEMENTARY_PAIRS:
                score += 0.35
                rule = rule or "complementary"

    non_neutrals = [c for c in clean if c not in NEUTRAL_COLORS]
    if len(non_neutrals) <= 1:
        score += 0.30
        rule = rule or "neutral-balance"
    elif len(non_neutrals) == 2:
        pair = (non_neutrals[0], non_neutrals[1])
        if pair in COMPLEMENTARY_PAIRS or any(set(pair).issubset(g) for g in SPLIT_COMPLEMENTARY_GROUPS):
            score += 0.22
        else:
            score -= 0.15
    else:
        score -= 0.35
    return max(0.1, min(1.0, score)), rule or "clash"


def suitability(item: Item) -> Tuple[float, float, bool]:
    raw = item.weather_suitability or {}
    lo = raw.get("min_temp")
    hi = raw.get("max_temp")
    rain_safe = raw.get("rain_safe")
    lo = float(DEFAULT_SUITABILITY["min_temp"] if lo is None else lo)
    hi = float(DEFAULT_SUITABILITY["max_temp"] if hi is None else hi)
    if lo > hi:
        lo, hi = hi, lo
    return lo, hi, bool(DEFAULT_SUITABILITY["rain_safe"] if rain_safe is None else rain_safe)


def passes_weather(item: Item, temp_c: float, is_raining: bool) -> bool:
    lo, hi, rain_safe = suitability(item)
    return lo <= temp_c <= hi and (rain_safe or not is_raining)


def weather_fit(item: Item, temp_c: float, is_raining: bool) -> float:
    """1.0 when today sits mid-range for the garment, 0.7 at the edge, then
    falling 0.08 per degree outside (relaxed slots only); -0.35 in rain if not
    rain-safe."""
    lo, hi, rain_safe = suitability(item)
    if lo <= temp_c <= hi:
        half = (hi - lo) / 2.0
        fit = 1.0 if half == 0 else 1.0 - 0.3 * abs(temp_c - (lo + hi) / 2.0) / half
    else:
        outside = lo - temp_c if temp_c < lo else temp_c - hi
        fit = 0.7 - 0.08 * outside
    if is_raining and not rain_safe:
        fit -= 0.35
    return max(0.0, min(1.0, fit))


def filter_by_weather(by_slot: Dict[str, List[Item]], temp_c: float,
                      is_raining: bool) -> Tuple[Dict[str, List[Item]], List[str], str]:
    """Step 1. Returns (items per slot that suit today, relaxed slots, outerwear mode)."""
    if by_slot["outerwear"] and temp_c < OUTERWEAR_REQUIRED_BELOW_C:
        outer_mode = "required"
    elif temp_c > OUTERWEAR_EXCLUDED_ABOVE_C:
        outer_mode = "excluded"
    else:
        outer_mode = "optional"

    required = {"top", "bottom"}
    if by_slot["footwear"]:
        required.add("footwear")
    if outer_mode == "required":
        required.add("outerwear")

    passed: Dict[str, List[Item]] = {}
    relaxed: List[str] = []
    for slot in SLOTS:
        items = by_slot[slot]
        if slot == "outerwear" and outer_mode == "excluded":
            passed[slot] = []
            continue
        ok = [it for it in items if passes_weather(it, temp_c, is_raining)]
        if not ok and items and slot in required:
            # Nothing the user owns suits today: use what they have, and say so.
            ok = list(items)
            relaxed.append(slot)
        passed[slot] = ok
    return passed, relaxed, outer_mode


def rejected_pair_weights(user_id: str, now: datetime) -> Dict[FrozenSet[str], float]:
    """Pairs of garments that appeared together in a rejected outfit, each
    weighted 0.5 and halving every 30 days."""
    rows = (
        db.session.query(OutfitFeedback.outfit_id, OutfitFeedback.created_at, OutfitItem.item_id)
        .join(OutfitItem, OutfitItem.outfit_id == OutfitFeedback.outfit_id)
        .filter(OutfitFeedback.user_id == user_id, OutfitFeedback.action == "reject")
        .all()
    )
    by_outfit: Dict[str, Tuple[Optional[datetime], List[str]]] = {}
    for outfit_id, created_at, item_id in rows:
        by_outfit.setdefault(outfit_id, (created_at, []))[1].append(item_id)

    weights: Dict[FrozenSet[str], float] = {}
    for created_at, item_ids in by_outfit.values():
        age_days = max(0.0, (now - (_as_utc(created_at) or now)).total_seconds() / 86400.0)
        weight = PAIR_PENALTY * compute_feedback_decay(age_days, PAIR_HALF_LIFE_DAYS)
        for a, b in combinations(sorted(set(item_ids)), 2):
            key = frozenset((a, b))
            weights[key] = weights.get(key, 0.0) + weight
    return weights


def recent_outfits(user_id: str, now: datetime) -> List[Tuple[FrozenSet[str], float]]:
    """(piece ids, age in hours) of this user's outfits from the last 24 h."""
    outfits = (Outfit.query.filter_by(user_id=user_id)
               .order_by(Outfit.created_at.desc()).limit(RECENT_LOOKBACK).all())
    recent = []
    for outfit in outfits:
        created = _as_utc(outfit.created_at)
        if created is None:
            continue
        age_hours = max(0.0, (now - created).total_seconds() / 3600.0)
        if age_hours <= RECENT_WINDOW_HOURS and outfit.item_ids:
            recent.append((frozenset(outfit.item_ids), age_hours))
    return recent


@dataclass
class ScoringContext:
    temp_c: float
    is_raining: bool
    preference: Optional[List[float]]
    pair_weights: Dict[FrozenSet[str], float]
    recent: List[Tuple[FrozenSet[str], float]]
    _fit: Dict[str, float] = field(default_factory=dict)
    _sim: Dict[str, float] = field(default_factory=dict)

    def fit(self, item: Item) -> float:
        if item.id not in self._fit:
            self._fit[item.id] = weather_fit(item, self.temp_c, self.is_raining)
        return self._fit[item.id]

    def similarity(self, item: Item) -> float:
        if item.id not in self._sim:
            sim = cosine(item.embedding, self.preference) if self.preference else None
            self._sim[item.id] = 0.5 if sim is None else (sim + 1.0) / 2.0
        return self._sim[item.id]


def score_combination(pieces: Sequence[Item], ctx: ScoringContext) -> Dict[str, Any]:
    """Step 3: the section 8 score and its breakdown for one combination."""
    harmony, rule = color_harmony_with_rule([p.color for p in pieces if p.color])
    fit = sum(ctx.fit(p) for p in pieces) / len(pieces)
    sim = sum(ctx.similarity(p) for p in pieces) / len(pieces)
    pair = min(PAIR_PENALTY_CAP, sum(
        ctx.pair_weights.get(frozenset((a.id, b.id)), 0.0) for a, b in combinations(pieces, 2)
    ))
    ids = frozenset(p.id for p in pieces)
    recent = max(
        (RECENT_WEIGHT * len(ids & shown) / len(ids | shown)
         * compute_feedback_decay(age_hours, RECENT_HALF_LIFE_HOURS)
         for shown, age_hours in ctx.recent),
        default=0.0,
    )
    score = W_COLOR * harmony + W_WEATHER * fit + W_PREFERENCE * sim - pair - recent
    return {
        "score": score, "color_harmony": harmony, "color_rule": rule, "weather_fit": fit,
        "preference_similarity": sim, "rejected_pair_penalty": pair, "recent_penalty": recent,
    }


def _best(options: Sequence[List[Item]], ctx: ScoringContext) -> Tuple[List[Item], Dict[str, Any]]:
    best = None
    for pieces in options:
        result = score_combination(pieces, ctx)
        if best is None or result["score"] > best[1]["score"]:
            best = (pieces, result)
    return best
```

Inside `class OutfitRecommendationEngine`, replace `calculate_color_harmony` and `generate_outfit` with:

```python
    @staticmethod
    def calculate_color_harmony(colors: List[str]) -> float:
        """Color harmony score only (used by the capsule planner)."""
        return color_harmony_with_rule(colors)[0]

    @staticmethod
    def _extend(base: List[Item], cands: Dict[str, List[Item]], outer_mode: str,
                ctx: ScoringContext) -> Tuple[List[Item], Dict[str, Any]]:
        """Attach outerwear (when required, or when it raises the score) and an
        accessory (only when it raises the score)."""
        if outer_mode == "required" and cands["outerwear"]:
            options = [base + [o] for o in cands["outerwear"]]
        elif outer_mode == "optional":
            options = [base] + [base + [o] for o in cands["outerwear"]]
        else:
            options = [base]
        with_outer, _ = _best(options, ctx)
        return _best([with_outer] + [with_outer + [a] for a in cands["accessory"]], ctx)

    @classmethod
    def generate_outfit(cls, user_id: str, weather: Dict[str, Any], occasion: str = "casual",
                        now: Optional[datetime] = None) -> Optional[Dict[str, Any]]:
        """Section 8: weather filter -> candidates -> score -> best. None when the
        user owns no top or no bottom."""
        now = now or datetime.now(timezone.utc)
        items = Item.query.filter_by(user_id=user_id).order_by(Item.created_at.asc()).all()
        by_slot: Dict[str, List[Item]] = {slot: [] for slot in SLOTS}
        for item in items:
            by_slot[slot_for_category(item.category)].append(item)
        if not by_slot["top"] or not by_slot["bottom"]:
            return None

        temp_c = float(weather["temperature"])
        is_raining = bool(weather.get("is_raining", False))
        passed, relaxed, outer_mode = filter_by_weather(by_slot, temp_c, is_raining)

        user = db.session.get(User, user_id)
        style = user.style_preference if user else None
        preference, cold_start = resolve_preference_vector(user_id, items)
        cands = {slot: top_k_for_slot(user_id, passed[slot], preference, style) for slot in SLOTS}

        ctx = ScoringContext(temp_c, is_raining, preference,
                             rejected_pair_weights(user_id, now), recent_outfits(user_id, now))
        best = None
        scored = 0
        for top in cands["top"]:
            for bottom in cands["bottom"]:
                for shoes in (cands["footwear"] or [None]):
                    base = [top, bottom] + ([shoes] if shoes else [])
                    scored += 1
                    pieces, result = cls._extend(base, cands, outer_mode, ctx)
                    if best is None or result["score"] > best[1]["score"]:
                        best = (pieces, result)

        pieces, result = best
        metrics = {k: round(v, 3) if isinstance(v, float) else v for k, v in result.items()}
        metrics.update({
            "cold_start": cold_start,
            "relaxed_slots": relaxed,
            "combinations_scored": scored,
            "candidates_per_slot": {slot: len(c) for slot, c in cands.items()},
        })
        color = (pieces[0].color or "daily").capitalize()
        return {
            "name": f"{occasion.capitalize()} {color} Look",
            "pieces": [(item, slot_for_category(item.category)) for item in pieces],
            "score": metrics["score"],
            "metrics": metrics,
            "occasion": occasion,
        }
```

Delete the old module imports (`random`, `select`) that are no longer used.

- [ ] **Step 5: `/generate` uses the result.** In `app/api/outfits.py::generate_outfit`, call `ai_engine.generate_outfit(user_id=g.user_id, weather=weather_dict, occasion=validated_data.occasion or "casual")` and replace the Task 1 piece-building block with:

```python
    outfit = Outfit(
        user_id=g.user_id,
        name=result["name"],
        weather_context=weather_dict,
        occasion=result["occasion"],
        status="generated",
        score=result["score"],
    )
    for item, slot in result["pieces"]:
        outfit.pieces.append(OutfitItem(item_id=item.id, slot=slot))
```

The audit line logs `result["metrics"]`; the response sets `outfit_dict["metrics"] = result["metrics"]`.

- [ ] **Step 6: Schema.** In `OutfitGenerateSchema` delete `preferred_category` and `preferred_color` (extra fields are ignored by Pydantic, so an old client still works).

- [ ] **Step 7: Run the full suite**

Run: `.venv/Scripts/python -m pytest -q`
Expected: all pass. If an old test in `test_outfits.py` asserted on removed behaviour, update it to the section 8 behaviour and say so in the commit message.

- [ ] **Step 8: Commit the backend**

```bash
git add backend/app/services backend/app/api/outfits.py backend/app/schemas/outfit.py backend/tests
git commit -m "feat(engine): section 8 recommender - weather filter, pgvector candidates, scored re-rank"
```

- [ ] **Step 9: Frontend.** In `frontend/src/lib/api.js`:

```js
  generateOutfit: ({ occasion, lat, lon } = {}) =>
    apiRequest("/api/outfits/generate", {
      method: "POST",
      body: JSON.stringify({ occasion, lat, lon }),
    }),
```

In `frontend/src/pages/roulette/index.js` delete `const [preferredColor, setPreferredColor] = useState("");` and the `preferred_color: preferredColor || null,` line.

- [ ] **Step 10: Build and commit**

Run: `cd frontend && npm run build`
Expected: build succeeds.

```bash
git add frontend/src/lib/api.js frontend/src/pages/roulette/index.js
git commit -m "feat(frontend): roulette stops sending preferred_color"
```

---

### Task 5: Verification and docs

**Files:**
- Modify: `CLAUDE.md` (sections 5, 8), `COLLABORATORS.md` (section 6 Q&A, section 7, progress log), `openspec/changes/archive/2026-12-06-recommender-to-spec/tasks.md`

- [ ] **Step 1: pgvector check.** If Docker is available: `docker compose up --build -d`, sign in, upload a few garments, generate, and compare `outfit.metrics.candidates_per_slot` and the chosen pieces with the same data on SQLite. If Docker is not available, record "pgvector query path not run against a real Postgres" in COLLABORATORS.md section 7 and in the final report.

- [ ] **Step 2: CLAUDE.md.** Section 5: mark `outfit_items`, `outfit_feedback`, `user_preference_vector` ✅ and `outfits.score` added. Section 8 step 3: the formula gains `− recent_penalty`, with one line defining it (0.30 × Jaccard overlap with outfits from the last 24 h, 6 h half-life) and "team decision 2026-12-06".

- [ ] **Step 3: COLLABORATORS.md.** Problem #9 struck through and marked fixed; roadmap Phase 3 → "Done in PR (`feat/recommender-to-spec`)"; test count updated; Q&A: "Is the recommender backed by research?" pointing at `design.md` "Basis and limits"; note that `preference_similarity` compares stand-in embeddings until Phase 4; progress log entry.

- [ ] **Step 4: Tick `openspec/changes/archive/2026-12-06-recommender-to-spec/tasks.md`.**

- [ ] **Step 5: Final run and commit**

Run: `cd backend && .venv/Scripts/python -m pytest -q` and `cd frontend && npm run build`
Expected: both green.

```bash
git add CLAUDE.md COLLABORATORS.md openspec/changes/archive/2026-12-06-recommender-to-spec/tasks.md
git commit -m "docs: record Phase 3 (recommender to spec); section 8 adds recent_penalty"
```
