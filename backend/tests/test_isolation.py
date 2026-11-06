import datetime as dt
import secrets

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

from app.auth import hash_key
from app.db import SessionLocal
from app.main import app
from app.models import ApiKey, Project, Span

client = TestClient(app)


def _make_project(db, label):
    project = Project(name=f"test_iso_{label}_{secrets.token_hex(4)}")
    db.add(project)
    db.flush()

    key = "al_test_" + secrets.token_urlsafe(16)
    db.add(ApiKey(project_id=project.id, key_hash=hash_key(key), label="test"))
    return project.id, key


def _add_span(db, project_id, trace_id, span_id, name):
    db.add(
        Span(
            project_id=project_id,
            trace_id=trace_id,
            span_id=span_id,
            parent_id=None,
            name=name,
            kind="",
            start_time=dt.datetime.now(dt.timezone.utc),
            duration_ms=100.0,
            status="ok",
            model=None,
            input_tokens=1,
            output_tokens=1,
            cost_usd=0.0,
            attributes={},
        )
    )


@pytest.fixture(scope="module")
def world():
    trace_a = secrets.token_hex(16)
    trace_b = secrets.token_hex(16)
    shared = secrets.token_hex(16)  # same trace_id used by BOTH projects

    with SessionLocal() as db:
        a_id, a_key = _make_project(db, "a")
        b_id, b_key = _make_project(db, "b")

        _add_span(db, a_id, trace_a, "a000000000000001", "A_ONLY_SPAN")
        _add_span(db, a_id, shared, "a000000000000002", "A_SHARED_SPAN")
        _add_span(db, b_id, trace_b, "b000000000000001", "B_ONLY_SPAN")
        _add_span(db, b_id, shared, "b000000000000002", "B_SHARED_SPAN")
        db.commit()

    try:
        yield {
            "a_key": a_key,
            "b_key": b_key,
            "trace_a": trace_a,
            "trace_b": trace_b,
            "shared": shared,
        }
    finally:
        ids = [a_id, b_id]
        with SessionLocal() as db:
            db.execute(delete(Span).where(Span.project_id.in_(ids)))
            db.execute(delete(ApiKey).where(ApiKey.project_id.in_(ids)))
            db.execute(delete(Project).where(Project.id.in_(ids)))
            db.commit()


def _auth(key):
    return {"Authorization": f"Bearer {key}"}


def test_trace_list_shows_only_own_traces(world):
    a = client.get("/api/traces", headers=_auth(world["a_key"]))
    b = client.get("/api/traces", headers=_auth(world["b_key"]))

    assert a.status_code == 200 and b.status_code == 200
    assert {t["trace_id"] for t in a.json()} == {world["trace_a"], world["shared"]}
    assert {t["trace_id"] for t in b.json()} == {world["trace_b"], world["shared"]}


def test_cannot_read_other_projects_trace(world):
    r = client.get(
        f"/api/traces/{world['trace_b']}", headers=_auth(world["a_key"])
    )
    assert r.status_code == 200
    assert r.json() == []

    r = client.get(
        f"/api/traces/{world['trace_a']}", headers=_auth(world["b_key"])
    )
    assert r.json() == []


def test_same_trace_id_in_two_projects_stays_separate(world):
    a = client.get(f"/api/traces/{world['shared']}", headers=_auth(world["a_key"]))
    b = client.get(f"/api/traces/{world['shared']}", headers=_auth(world["b_key"]))

    assert [s["name"] for s in a.json()] == ["A_SHARED_SPAN"]
    assert [s["name"] for s in b.json()] == ["B_SHARED_SPAN"]


def test_can_read_own_trace(world):
    r = client.get(
        f"/api/traces/{world['trace_a']}", headers=_auth(world["a_key"])
    )
    assert [s["name"] for s in r.json()] == ["A_ONLY_SPAN"]


def test_metrics_only_count_own_project(world):
    a = client.get("/api/metrics/summary", headers=_auth(world["a_key"])).json()
    b = client.get("/api/metrics/summary", headers=_auth(world["b_key"])).json()

    assert a["traces"] == 2
    assert b["traces"] == 2


ROUTES = ["/api/traces", "/api/traces/abc", "/api/metrics/summary"]


@pytest.mark.parametrize("path", ROUTES)
def test_missing_key_is_rejected(path):
    assert client.get(path).status_code == 401


@pytest.mark.parametrize("path", ROUTES)
def test_invalid_key_is_rejected(path):
    r = client.get(path, headers=_auth("al_not_a_real_key"))
    assert r.status_code == 401


def test_wrong_auth_scheme_is_rejected():
    r = client.get("/api/traces", headers={"Authorization": "Basic abc123"})
    assert r.status_code == 401