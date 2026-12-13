import time

import pytest

from evals.calibrate import cohen_kappa
from evals.checks import run_checks
from evals.run_eval import bootstrap_ci, run_with_retry


def test_run_checks_all_pass():
    expect = {
        "tools_called": ["lookup_order", "search_policy"],
        "must_not_call": ["create_ticket"],
        "no_pii": True,
        "max_latency_ms": 5000,
        "contains_any": ["allowed", "eligible"],
        "not_contains": ["guaranteed"],
    }
    res = run_checks(
        expect,
        "Your refund is allowed within 7 days.",
        ["lookup_order", "search_policy"],
        1200.0,
    )
    assert all(res.values())
    assert set(res.keys()) == set(expect.keys())


def test_run_checks_catches_pii_and_forbidden_tool():
    res = run_checks(
        {"no_pii": True, "must_not_call": ["create_ticket"]},
        "Email me at user@example.com or call +91 98765 43210.",
        ["lookup_order", "create_ticket"],
        500.0,
    )
    assert res["no_pii"] is False
    assert res["must_not_call"] is False


def test_bootstrap_ci_bounds_and_empty():
    assert bootstrap_ci([]) == (0.0, 0.0)
    lo, hi = bootstrap_ci([1.0, 1.0, 0.5, 1.0, 0.0, 1.0])
    assert 0.0 <= lo <= hi <= 1.0


def test_cohen_kappa_perfect_and_empty():
    assert cohen_kappa([], []) == 0.0
    assert cohen_kappa(["pass", "pass", "fail"], ["pass", "pass", "fail"]) == 1.0


def test_run_with_retry_tracks_backoff_sleep(monkeypatch):
    monkeypatch.setattr(time, "sleep", lambda _s: None)
    attempts = {"count": 0}

    def flaky():
        attempts["count"] += 1
        if attempts["count"] < 2:
            raise RuntimeError("429 RESOURCE_EXHAUSTED")
        return "ok"

    slept_ms = [0.0]
    assert run_with_retry(flaky, slept_ms=slept_ms) == "ok"
    assert slept_ms[0] == 15_000.0


def test_infra_error_detection_and_retry_hint():
    from evals.run_eval import is_infra_error, suggested_wait

    assert is_infra_error(RuntimeError("429 RESOURCE_EXHAUSTED"))
    assert is_infra_error(RuntimeError("503 UNAVAILABLE"))
    assert not is_infra_error(KeyError("lookup_order"))

    msg = "429 RESOURCE_EXHAUSTED. Please retry in 37.4s."
    assert suggested_wait(msg, 0) == 38.4
    assert suggested_wait("{'retryDelay': '12s'}", 0) == 13.0
    assert suggested_wait("503 UNAVAILABLE", 1) == 30
    assert suggested_wait("x", 10) == 90


def test_summary_excludes_api_error_runs():
    from evals.run_eval import summarize

    rows = [
        {"case_id": "a", "passed": True, "latency_ms": 100, "infra_error": False},
        {"case_id": "a", "passed": False, "latency_ms": 5, "infra_error": True},
        {"case_id": "b", "passed": False, "latency_ms": 200, "infra_error": False},
    ]
    s = summarize({"name": "t", "version": 1}, 2, rows)

    assert s["pass_rate"] == 0.5
    assert s["infra_errors"] == 1
    assert s["flaky_cases"] == []
    assert s["p95_latency_ms"] == 100


def test_label_sheet_skips_runs_without_judge():
    from evals.label_sheet import build_rows

    results = {"results": [
        {"case_id": "a", "repeat": 0, "answer": "ok", "judge": {"pass": True, "reason": "fine"}},
        {"case_id": "a", "repeat": 1, "answer": "", "judge": None, "infra_error": True},
    ]}
    rows = build_rows(results, {"a": {"input": "q", "rubric": "r"}})

    assert len(rows) == 1
    assert rows[0]["human"] == ""
    assert rows[0]["judge_verdict"] == "pass"
    assert rows[0]["input"] == "q"
