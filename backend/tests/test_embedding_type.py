import numpy as np
from sqlalchemy.dialects import postgresql

from app.models.base import EmbeddingVector


def test_pgvector_numpy_result_becomes_a_plain_list():
    # On Postgres, pgvector hands back a numpy array; every caller (has_embedding,
    # cosine helpers, the engine) expects the List[float] this type promises.
    out = EmbeddingVector(3).process_result_value(
        np.array([0.5, 0.25, 0.0], dtype=np.float32), postgresql.dialect())
    assert type(out) is list
    assert out == [0.5, 0.25, 0.0]
    assert all(type(x) is float for x in out)
    assert bool(out) is True
