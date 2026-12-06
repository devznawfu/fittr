"""
Step 2 of the section 8 engine: per-slot candidate search by cosine distance to
the user's preference vector. On Postgres this is a pgvector query
(`ORDER BY embedding <=> :p LIMIT 8`); on the dev SQLite database the same
ranking is computed in Python, so the API behaves the same (CLAUDE.md section 4).
"""
import logging
from datetime import timezone
from typing import Dict, List, Optional, Sequence, Tuple

from sqlalchemy import text

from app.models.base import db
from app.models.item import Item
from app.models.preference import UserPreferenceVector
from app.services.vectors import cosine, embedding_space, l2_normalize, preferred_space, weighted_mean

logger = logging.getLogger("fittr.candidates")

K_PER_SLOT = 8
_iterative_scan_supported: Optional[bool] = None


def resolve_preference_vector(user_id: str, items: Sequence[Item]) -> Tuple[Optional[List[float]], bool, str]:
    """The stored taste vector, else (cold start) the mean of the user's item
    embeddings in one vector space (the model space if the user has any).
    Returns (vector or None, cold_start, space)."""
    row = db.session.get(UserPreferenceVector, user_id)
    if row is not None and row.vector:
        vec = l2_normalize(row.vector)
        if vec:
            return vec, False, embedding_space(row.cv_backend)
    space = preferred_space(it.cv_backend for it in items if it.embedding)
    mean = weighted_mean((1.0, it.embedding) for it in items
                         if it.embedding and embedding_space(it.cv_backend) == space)
    return (l2_normalize(mean) if mean else None), True, space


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
                   style: Optional[str] = None, k: int = K_PER_SLOT, space: Optional[str] = None) -> List[Item]:
    """The k items (already weather-filtered, one slot) closest to the preference
    vector. Ties go to the onboarding style. Items without a comparable embedding
    (none yet, or one from another vector space) fill any places left, style
    match then newest first."""
    def comparable(it: Item) -> bool:
        return bool(it.embedding) and (space is None or embedding_space(it.cv_backend) == space)

    with_emb = [it for it in items if comparable(it)]
    without = [it for it in items if not comparable(it)]

    def fallback_key(it: Item):
        return (not _style_match(it, style), -_timestamp(it))

    if preference is None:
        ranked = sorted(with_emb, key=fallback_key)
    else:
        if _use_pgvector():
            distances = _pgvector_distances(user_id, [it.id for it in with_emb], preference, k)
            if len(distances) < min(k, len(with_emb)):
                # pgvector < 0.8 has no iterative scan, so a filtered HNSW query
                # can come back short (even empty). Rank exactly instead.
                logger.warning("pgvector returned %d of %d candidates; using exact ranking",
                               len(distances), min(k, len(with_emb)))
                distances = _python_distances(with_emb, preference, k)
        else:
            distances = _python_distances(with_emb, preference, k)
        by_id = {it.id: it for it in with_emb}
        ranked = sorted(
            (by_id[item_id] for item_id in distances if item_id in by_id),
            key=lambda it: (round(distances[it.id], 6), not _style_match(it, style)),
        )
    return (ranked + sorted(without, key=fallback_key))[:k]
