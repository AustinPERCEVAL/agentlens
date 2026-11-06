from redis.exceptions import RedisError

from app.ratelimit import rate_limit_retry_after


class FakeRedis:
    def __init__(self):
        self.counts = {}
        self.expires = {}

    def incr(self, key):
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]

    def expire(self, key, seconds):
        self.expires[key] = seconds


class BrokenRedis:
    def incr(self, key):
        raise RedisError("down")

    def expire(self, key, seconds):
        raise RedisError("down")


def test_allows_up_to_limit_then_blocks(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "3")
    r = FakeRedis()

    assert [rate_limit_retry_after(r, 1, now=1000.0) for _ in range(3)] == [0, 0, 0]
    assert rate_limit_retry_after(r, 1, now=1000.0) > 0


def test_retry_after_is_within_window(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "1")
    r = FakeRedis()

    rate_limit_retry_after(r, 1, now=1000.0)
    wait = rate_limit_retry_after(r, 1, now=1000.0)

    assert 1 <= wait <= 60


def test_limit_is_per_project(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "1")
    r = FakeRedis()

    assert rate_limit_retry_after(r, 1, now=1000.0) == 0
    assert rate_limit_retry_after(r, 1, now=1000.0) > 0
    assert rate_limit_retry_after(r, 2, now=1000.0) == 0


def test_new_window_resets_the_count(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "1")
    r = FakeRedis()

    assert rate_limit_retry_after(r, 1, now=1000.0) == 0
    assert rate_limit_retry_after(r, 1, now=1000.0) > 0
    assert rate_limit_retry_after(r, 1, now=1060.0) == 0


def test_zero_disables_the_limit(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "0")
    r = FakeRedis()

    assert all(rate_limit_retry_after(r, 1, now=1000.0) == 0 for _ in range(50))


def test_redis_failure_fails_open(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "1")
    assert rate_limit_retry_after(BrokenRedis(), 1, now=1000.0) == 0