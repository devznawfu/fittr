"""Rate limits (CLAUDE.md 2.4, layer 2): a per-user default on every
signed-in route, tighter limits on the costly ones, and a limiter that stays
correct across threads and forgets idle keys."""
import threading

import pytest

from app.core import middleware
from app.core.middleware import InMemoryRateLimiter, parse_limit


@pytest.fixture
def limits_on(app):
    app.config["RATELIMIT_IN_TESTS"] = True
    middleware.rate_limiter._records.clear()
    yield app
    app.config["RATELIMIT_IN_TESTS"] = False
    middleware.rate_limiter._records.clear()


def test_every_signed_in_route_has_a_per_user_default(client, auth_headers, limits_on):
    limits_on.config["RATELIMIT_DEFAULT"] = "3/minute"
    codes = [client.get("/api/items", headers=auth_headers).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert client.get("/api/users/me", headers=auth_headers).status_code == 429  # same user, any route


def test_generate_has_its_own_tighter_limit(client, auth_headers, limits_on):
    limits_on.config["RATELIMIT_DEFAULT"] = "1000/minute"
    codes = [client.post("/api/outfits/generate", headers=auth_headers, json={"lat": 1, "lon": 2}).status_code
             for _ in range(31)]
    assert 429 not in codes[:30]  # (400: this test user owns no clothes)
    assert codes[30] == 429


def test_the_limiter_counts_right_across_threads():
    limiter = InMemoryRateLimiter()
    allowed = []

    def hit():
        for _ in range(50):
            allowed.append(limiter.is_allowed("k", max_requests=100, window_seconds=60))

    threads = [threading.Thread(target=hit) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sum(allowed) == 100


def test_idle_keys_are_forgotten(monkeypatch):
    limiter = InMemoryRateLimiter()
    clock = [1000.0]
    monkeypatch.setattr(middleware.time, "time", lambda: clock[0])
    for i in range(500):
        limiter.is_allowed(f"visitor-{i}", 10)
    clock[0] += 2 * InMemoryRateLimiter.IDLE_SECONDS
    for _ in range(InMemoryRateLimiter.SWEEP_EVERY):
        limiter.is_allowed("still-here", 10_000)
    assert limiter.size() == 1


def test_limit_strings_parse():
    assert parse_limit("300/minute") == (300, 60)
    assert parse_limit("2/second") == (2, 1)
    assert parse_limit("nonsense") == (300, 60)


def test_uploads_have_their_own_limit(client, auth_headers, limits_on):
    """25 uploads a minute per person; the 26th is refused before any work
    (an empty request still counts, so no photo is needed)."""
    headers = {"Authorization": auth_headers["Authorization"]}
    codes = [client.post("/api/items", headers=headers, data={}).status_code for _ in range(26)]
    assert codes[:25] == [400] * 25 and codes[25] == 429
