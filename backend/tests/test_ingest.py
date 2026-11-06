import datetime as dt
import gzip
import json
import secrets

import pytest
from fastapi.testclient import TestClient
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import (
    ExportTraceServiceRequest,
)
from redis.exceptions import RedisError
from sqlalchemy import delete, func, select

import app.main as main_module
from app.auth import get_project_id
from app.db import SessionLocal
from app.ingest import PayloadTooLarge, parse_otlp
from app.main import app as fastapi_app
from app.models import Project, Span
from app.worker import handle

client = TestClient(fastapi_app)

TRACE_ID = bytes.fromhex("0123456789abcdef0123456789abcdef")


# ---------- helpers ----------

def make_request(n=1, error=False, parent=None):
    req = ExportTraceServiceRequest()
    scope = req.resource_spans.add().scope_spans.add()
    for i in range(n):
        s = scope.spans.add()
        s.trace_id = TRACE_ID
        s.span_id = (i + 1).to_bytes(8, "big")
        if parent is not None:
            s.parent_span_id = parent
        s.name = f"span {i}"
        s.start_time_unix_nano = 1_000_000_000
        s.end_time_unix_nano = 1_500_000_000
        if error:
            s.status.code = 2
    return req.SerializeToString()


class FakeRedis:
    def __init__(self):
        self.counts = {}
        self.added = []

    def incr(self, key):
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]

    def expire(self, key, seconds):
        pass

    def xadd(self, stream, fields):
        self.added.append((stream, fields))


class DownRedis(FakeRedis):
    def xadd(self, stream, fields):
        raise RedisError("down")


@pytest.fixture
def api(monkeypatch):
    """HTTP tests: fake Redis, no real API key, rate limit off."""
    fake = FakeRedis()
    monkeypatch.setattr(main_module, "r", fake)
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "0")
    fastapi_app.dependency_overrides[get_project_id] = lambda: 12345
    try:
        yield fake
    finally:
        fastapi_app.dependency_overrides.pop(get_project_id, None)


# ---------- parse_otlp (unit) ----------

def test_500_spans_accepted():
    assert len(parse_otlp(make_request(500))) == 500


def test_501_spans_rejected():
    with pytest.raises(PayloadTooLarge):
        parse_otlp(make_request(501))


def test_gzip_roundtrip():
    spans = parse_otlp(gzip.compress(make_request(3)), "gzip")
    assert len(spans) == 3


def test_gzip_bomb_rejected():
    bomb = gzip.compress(b"\0" * (9 * 1024 * 1024))
    with pytest.raises(PayloadTooLarge):
        parse_otlp(bomb, "gzip")


def test_invalid_gzip_rejected():
    with pytest.raises(ValueError):
        parse_otlp(b"this is not gzip", "gzip")


def test_truncated_gzip_rejected():
    data = gzip.compress(make_request(50))
    with pytest.raises(ValueError):
        parse_otlp(data[:-10], "gzip")


def test_unsupported_encoding_rejected():
    with pytest.raises(ValueError):
        parse_otlp(make_request(1), "br")


def test_identity_encoding_accepted():
    assert len(parse_otlp(make_request(1), "identity")) == 1


def test_invalid_protobuf_rejected():
    with pytest.raises(ValueError):
        parse_otlp(b"\xff\xff\xff")


def test_uncompressed_over_8mb_rejected():
    with pytest.raises(PayloadTooLarge):
        parse_otlp(b"\0" * (8 * 1024 * 1024 + 1))


def test_error_status_and_parent_mapping():
    parent = bytes.fromhex("aabbccddeeff0011")
    spans = parse_otlp(make_request(1, error=True, parent=parent))
    assert spans[0]["status"] == "error"
    assert spans[0]["parent_id"] == "aabbccddeeff0011"

    root = parse_otlp(make_request(1))
    assert root[0]["status"] == "ok"
    assert root[0]["parent_id"] is None


def test_empty_body_gives_no_spans():
    assert parse_otlp(b"") == []


# ---------- POST /v1/traces (HTTP) ----------

def test_valid_request_is_queued(api):
    r = client.post("/v1/traces", content=make_request(2))
    assert r.status_code == 200
    assert len(api.added) == 1

    stream, fields = api.added[0]
    assert stream == "spans"
    assert fields["project_id"] == 12345
    assert len(json.loads(fields["spans"])) == 2


def test_body_over_1mb_returns_413(api):
    r = client.post("/v1/traces", content=b"x" * (1024 * 1024 + 1))
    assert r.status_code == 413
    assert api.added == []


def test_garbage_body_returns_400(api):
    r = client.post("/v1/traces", content=b"\xff\xff\xff")
    assert r.status_code == 400
    assert api.added == []


def test_501_spans_returns_413(api):
    r = client.post("/v1/traces", content=make_request(501))
    assert r.status_code == 413
    assert api.added == []


def test_500_spans_returns_200(api):
    r = client.post("/v1/traces", content=make_request(500))
    assert r.status_code == 200
    assert len(json.loads(api.added[0][1]["spans"])) == 500


def test_gzip_request_is_accepted(api):
    r = client.post(
        "/v1/traces",
        content=gzip.compress(make_request(2)),
        headers={"Content-Encoding": "gzip"},
    )
    assert r.status_code == 200
    assert len(api.added) == 1


def test_gzip_bomb_returns_413(api):
    bomb = gzip.compress(b"\0" * (9 * 1024 * 1024))
    r = client.post(
        "/v1/traces",
        content=bomb,
        headers={"Content-Encoding": "gzip"},
    )
    assert r.status_code == 413
    assert api.added == []


def test_invalid_gzip_returns_400(api):
    r = client.post(
        "/v1/traces",
        content=b"not gzip at all",
        headers={"Content-Encoding": "gzip"},
    )
    assert r.status_code == 400


def test_unsupported_encoding_returns_400(api):
    r = client.post(
        "/v1/traces",
        content=make_request(1),
        headers={"Content-Encoding": "br"},
    )
    assert r.status_code == 400


def test_redis_down_returns_503_with_retry_after(api, monkeypatch):
    monkeypatch.setattr(main_module, "r", DownRedis())
    r = client.post("/v1/traces", content=make_request(1))
    assert r.status_code == 503
    assert r.headers["Retry-After"] == "5"


def test_empty_body_returns_200_and_queues_nothing(api):
    r = client.post("/v1/traces", content=b"")
    assert r.status_code == 200
    assert api.added == []


def test_rate_limit_returns_429(api, monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_PER_MIN", "1")
    first = client.post("/v1/traces", content=make_request(1))
    second = client.post("/v1/traces", content=make_request(1))

    assert first.status_code == 200
    assert second.status_code == 429
    assert int(second.headers["Retry-After"]) >= 1
    assert len(api.added) == 1


def test_ingest_requires_api_key():
    r = client.post("/v1/traces", content=make_request(1))
    assert r.status_code == 401


# ---------- worker idempotency (uses the real database) ----------

@pytest.fixture
def two_projects():
    with SessionLocal() as db:
        ids = []
        for label in ("a", "b"):
            p = Project(name=f"test_ing_{label}_{secrets.token_hex(4)}")
            db.add(p)
            db.flush()
            ids.append(p.id)
        db.commit()

    try:
        yield ids
    finally:
        with SessionLocal() as db:
            db.execute(delete(Span).where(Span.project_id.in_(ids)))
            db.execute(delete(Project).where(Project.id.in_(ids)))
            db.commit()


def _fields(project_id, spans):
    return {
        b"project_id": str(project_id).encode(),
        b"spans": json.dumps(spans).encode(),
    }


def _span_dict():
    return {
        "trace_id": secrets.token_hex(16),
        "span_id": "0123456789abcdef",
        "parent_id": None,
        "name": "idempotency test",
        "start_ns": int(dt.datetime.now().timestamp() * 1e9),
        "duration_ms": 10.0,
        "status": "ok",
        "attributes": {},
    }


def _count(project_id):
    with SessionLocal() as db:
        return db.execute(
            select(func.count()).select_from(Span).where(
                Span.project_id == project_id
            )
        ).scalar_one()


def test_duplicate_span_is_stored_once(two_projects):
    a, _b = two_projects
    fields = _fields(a, [_span_dict()])

    handle(fields)
    handle(fields)

    assert _count(a) == 1


def test_same_ids_in_two_projects_are_both_stored(two_projects):
    a, b = two_projects
    span = _span_dict()

    handle(_fields(a, [span]))
    handle(_fields(b, [span]))

    assert _count(a) == 1
    assert _count(b) == 1