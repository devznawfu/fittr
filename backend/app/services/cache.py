"""
Small TTL cache used by the hub to avoid hammering external providers
(CLAUDE.md section 11: weather cached per rounded coordinate for 10 minutes).

CACHE_BACKEND=redis -> Redis (Docker stack, shared by all gunicorn workers)
anything else       -> in-memory dict (local dev and tests)

A cache must never break a request: any Redis error is logged and treated
as a miss.
"""
import json
import logging
import threading
import time
from typing import Any, Optional

logger = logging.getLogger("fittr.cache")


class MemoryCache:
    def __init__(self):
        self._data = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Optional[Any]:
        with self._lock:
            entry = self._data.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if time.time() >= expires_at:
                del self._data[key]
                return None
            return value

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        with self._lock:
            self._data[key] = (time.time() + ttl_seconds, value)


class RedisCache:
    def __init__(self, url: str):
        import redis

        self._client = redis.Redis.from_url(url, socket_timeout=1, socket_connect_timeout=1)

    def get(self, key: str) -> Optional[Any]:
        try:
            raw = self._client.get(key)
            return json.loads(raw) if raw is not None else None
        except Exception as exc:  # noqa: BLE001 - cache failures must not break requests
            logger.warning(f"Redis cache get failed ({type(exc).__name__}); treating as miss.")
            return None

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        try:
            self._client.setex(key, ttl_seconds, json.dumps(value))
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"Redis cache set failed ({type(exc).__name__}); continuing without cache.")


class Cache:
    """App-wide cache handle; the backend is chosen in init_app()."""

    def __init__(self):
        self._backend = MemoryCache()

    def init_app(self, app) -> None:
        if str(app.config.get("CACHE_BACKEND", "memory")).lower() == "redis":
            self._backend = RedisCache(app.config["REDIS_URL"])
        else:
            self._backend = MemoryCache()

    def get(self, key: str) -> Optional[Any]:
        return self._backend.get(key)

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        self._backend.set(key, value, ttl_seconds)


cache = Cache()
