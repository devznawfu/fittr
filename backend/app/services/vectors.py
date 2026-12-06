"""Small vector helpers shared by the engine and the preference task."""
import math
from typing import Iterable, List, Optional, Sequence, Tuple


MODEL_SPACE = "sam2+openfashionclip"
STAND_IN_SPACE = "heuristic"


def embedding_space(cv_backend: Optional[str]) -> str:
    """The vector space an embedding lives in. Rows from before Phase 4 have no
    backend recorded and were embedded by the stand-in."""
    return cv_backend or STAND_IN_SPACE


def preferred_space(backends: Iterable[Optional[str]]) -> str:
    """The model space if any embedding is in it, else the stand-in space."""
    return MODEL_SPACE if any(embedding_space(b) == MODEL_SPACE for b in backends) else STAND_IN_SPACE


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
