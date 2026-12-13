"""Tests for the dashboard insight routes: search, project info, time series
and breakdowns. Each test builds its own project so nothing leaks between
projects or test files."""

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


def _span(project_id, trace_id, span_id, parent_id, name, kind, start, ms,
          status="ok", model=None, tokens=(0, 0), cost=0.0, attributes=None):
    return Span(
        project_id=project_id,
        trace_id=trace_id,
        span_id=span_id,
        parent_id=parent_id,
        name=name,
        kind=kind,
        start_time=start,
        duration_ms=ms,
        status=status,
        model=model,
        input_tokens=tokens[0],
        output_tokens=tokens[1],
        cost_usd=cost,
        attributes=attributes or {},
    )


@pytest.fixture(scope="module")
def world():
    now = dt.datetime.now(dt.timezone.utc)
    good = "a" * 30 + secrets.token_hex(1)
    bad = "b" * 30 + secrets.token_hex(1)

    with SessionLocal() as db:
        project = Project(name=f"test_insights_{secrets.token_hex(4)}")
        db.add(project)
        db.flush()
        pid = project.id

        key = "al_test_" + secrets.token_urlsafe(16)
        db.add(ApiKey(project_id=pid, key_hash=hash_key(key), label="test"))

        # A healthy trace: agent -> chat + lookup_order tool.
        db.add_all([
            _span(pid, good, "1000000000000001", None, "invoke_agent support",
                  "invoke_agent", now - dt.timedelta(minutes=10), 900.0,
                  attributes={"gen_ai.agent.name": "support",
                              "agent.input": "Refund for order 1042?"}),
            _span(pid, good, "1000000000000002", "1000000000000001", "chat sim",
                  "chat", now - dt.timedelta(minutes=10), 400.0, model="sim",
                  tokens=(100, 20), cost=0.001),
            _span(pid, good, "1000000000000003", "1000000000000001",
                  "execute_tool lookup_order", "execute_tool",
                  now - dt.timedelta(minutes=10), 5.0,
                  attributes={"gen_ai.tool.name": "lookup_order"}),
        ])
        # A failing trace a few minutes later.
        db.add_all([
            _span(pid, bad, "2000000000000001", None, "invoke_agent support",
                  "invoke_agent", now - dt.timedelta(minutes=2), 1500.0,
                  status="error",
                  attributes={"gen_ai.agent.name": "support",
                              "agent.input": "Where is 100%_done?"}),
            _span(pid, bad, "2000000000000002", "2000000000000001", "chat sim",
                  "chat", now - dt.timedelta(minutes=2), 1400.0, status="error",
                  model="sim", tokens=(200, 0)),
        ])
        db.commit()

    try:
        yield {"key": key, "good": good, "bad": bad, "pid": pid}
    finally:
        with SessionLocal() as db:
            db.execute(delete(Span).where(Span.project_id == pid))
            db.execute(delete(ApiKey).where(ApiKey.project_id == pid))
            db.execute(delete(Project).where(Project.id == pid))
            db.commit()


def _get(world, path, **params):
    r = client.get(path, params=params,
                   headers={"Authorization": f"Bearer {world['key']}"})
    assert r.status_code == 200, r.text
    return r.json()


def test_trace_list_has_previews_and_call_counts(world):
    rows = {t["trace_id"]: t for t in _get(world, "/api/traces")}

    good = rows[world["good"]]
    assert good["input_preview"] == "Refund for order 1042?"
    assert good["tool_calls"] == 1
    assert good["llm_calls"] == 1
    assert good["has_error"] is False
    assert rows[world["bad"]]["has_error"] is True


@pytest.mark.parametrize("q, expected", [
    ("lookup_order", "good"),        # child span (tool) name
    ("REFUND", "good"),              # agent input, case-insensitive
    ("bbbb", "bad"),                 # trace id prefix
    ("100%_", "bad"),                # LIKE wildcards are matched literally
])
def test_search(world, q, expected):
    ids = [t["trace_id"] for t in _get(world, "/api/traces", q=q)]
    assert ids == [world[expected]]


def test_search_wildcards_do_not_match_everything(world):
    # Only the failing trace's input literally contains "%".
    ids = [t["trace_id"] for t in _get(world, "/api/traces", q="%")]
    assert ids == [world["bad"]]
    # As a LIKE pattern "r%1" would match "Refund for order 1042?".
    assert _get(world, "/api/traces", q="r%1") == []


def test_project_info(world):
    info = _get(world, "/api/project")
    assert info["id"] == world["pid"]
    assert info["name"].startswith("test_insights_")
    assert info["traces"] == 2
    assert info["spans"] == 5


def test_timeseries_auto_covers_all_traces(world):
    ts = _get(world, "/api/metrics/timeseries", buckets=10)
    assert len(ts["points"]) == 10
    assert sum(p["traces"] for p in ts["points"]) == 2
    assert sum(p["errors"] for p in ts["points"]) == 1
    # Oldest trace lands in the first bucket, newest in the last.
    assert ts["points"][0]["traces"] == 1
    assert ts["points"][-1]["traces"] == 1


def test_timeseries_fixed_window(world):
    ts = _get(world, "/api/metrics/timeseries", range="15m", buckets=15)
    assert sum(p["traces"] for p in ts["points"]) == 2

    r = client.get("/api/metrics/timeseries", params={"range": "1y"},
                   headers={"Authorization": f"Bearer {world['key']}"})
    assert r.status_code == 422


def test_breakdown(world):
    b = _get(world, "/api/metrics/breakdown")
    ops = {(o["kind"], o["name"]): o for o in b["operations"]}

    assert ops[("execute_tool", "lookup_order")]["calls"] == 1
    assert ops[("chat", "sim")]["calls"] == 2
    assert ops[("chat", "sim")]["errors"] == 1
    assert ops[("invoke_agent", "support")]["calls"] == 2

    models = {m["model"]: m for m in b["models"]}
    assert models["sim"]["input_tokens"] == 300

    hist = b["latency_histogram"]
    assert len(hist) == 16
    assert sum(h["traces"] for h in hist) == 2


@pytest.mark.parametrize("path", [
    "/api/project", "/api/metrics/timeseries", "/api/metrics/breakdown",
])
def test_insight_routes_need_a_key(path):
    assert client.get(path).status_code == 401
