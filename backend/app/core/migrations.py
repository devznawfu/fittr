"""Schema steps that create_all() cannot do by itself."""
import json
import uuid
from datetime import datetime, timezone
from typing import List

from sqlalchemy import inspect, text

from app.cv.naming import auto_name, is_placeholder_name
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


def backfill_placeholder_names(conn, logger) -> int:
    """Name tagged garments still called "New Garment" or a bare capture label
    ("Top") from their tags, e.g. "Navy jeans" (Phase 6). Only placeholder
    names on items the CV pipeline has finished are touched, so it is safe to
    run on every start. Returns how many rows were renamed."""
    if "items" not in inspect(conn).get_table_names():
        return 0
    rows = conn.execute(text(
        "SELECT id, name, color, subcategory, category FROM items WHERE processed_image_key IS NOT NULL"
    )).fetchall()
    renamed = 0
    for row in rows:
        if not is_placeholder_name(row.name):
            continue
        name = auto_name(row.color, row.subcategory, row.category)
        if is_placeholder_name(name):
            continue  # nothing better to say than the label it already has
        conn.execute(text("UPDATE items SET name = :n WHERE id = :i"), {"n": name, "i": row.id})
        renamed += 1
    if renamed:
        logger.info(f"Data: named {renamed} garments from their tags (were placeholders)")
    return renamed


def backfill_item_status(conn, logger) -> int:
    """Give rows from before items.status one (CLAUDE.md section 5): a cut-out
    means ready; otherwise the latest job decides (failed -> failed, anything
    else -> processing, which a stale job then fails when polled). Only NULL
    rows are touched, so it is safe to run on every start."""
    if "items" not in inspect(conn).get_table_names():
        return 0
    rows = conn.execute(text("SELECT id, processed_image_key FROM items WHERE status IS NULL")).fetchall()
    for row in rows:
        if row.processed_image_key:
            status = "ready"
        else:
            last = conn.execute(text(
                "SELECT status FROM async_jobs WHERE item_id = :i ORDER BY created_at DESC LIMIT 1"
            ), {"i": row.id}).scalar()
            status = "failed" if last == "failed" else "processing"
        conn.execute(text("UPDATE items SET status = :s WHERE id = :i"), {"s": status, "i": row.id})
    if rows:
        logger.info(f"Data: set items.status on {len(rows)} older garments")
    return len(rows)
