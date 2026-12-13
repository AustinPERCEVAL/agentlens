import json
import sys
from pathlib import Path

import pytest

from evals import compare


def make_summary(case_ids, failed_cases=None, latency=1000):
    failed_cases = failed_cases or {}

    results = []
    for case_id in case_ids:
        outcomes = failed_cases.get(case_id, [True])
        for repeat, passed in enumerate(outcomes):
            results.append({
                "case_id": case_id,
                "repeat": repeat,
                "passed": passed,
            })

    rates = [r["passed"] for r in results]
    pass_rate = sum(rates) / len(rates) if rates else 0

    return {
        "pass_rate": pass_rate,
        "p95_latency_ms": latency,
        "ci_low": pass_rate,
        "ci_high": pass_rate,
        "flaky_cases": [],
        "results": results,
    }


def run_gate(tmp_path, monkeypatch, baseline, candidate):
    baseline_path = tmp_path / "baseline.json"
    candidate_path = tmp_path / "candidate.json"

    baseline_path.write_text(json.dumps(baseline), encoding="utf-8")
    candidate_path.write_text(json.dumps(candidate), encoding="utf-8")

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "compare",
            "--baseline",
            str(baseline_path),
            "--candidate",
            str(candidate_path),
        ],
    )

    with pytest.raises(SystemExit) as exc:
        compare.main()

    return exc.value.code


def test_equal_results_pass(tmp_path, monkeypatch):
    baseline = make_summary(["case-a", "case-b"])
    candidate = make_summary(["case-a", "case-b"])

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 0


def test_overall_pass_rate_drop_fails(tmp_path, monkeypatch):
    baseline = make_summary(["case-a", "case-b"])
    candidate = make_summary(
        ["case-a", "case-b"],
        failed_cases={"case-a": [False], "case-b": [True]},
    )

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1


def test_latency_regression_fails(tmp_path, monkeypatch):
    baseline = make_summary(["case-a"], latency=1000)
    candidate = make_summary(["case-a"], latency=1600)

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1


def test_per_case_regression_fails_even_if_overall_drop_is_small(
    tmp_path, monkeypatch
):
    case_ids = [f"case-{i}" for i in range(100)]
    baseline = make_summary(case_ids)

    candidate = make_summary(
        case_ids,
        failed_cases={"case-0": [True, False]},
    )

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1


def test_missing_candidate_case_fails(tmp_path, monkeypatch):
    baseline = make_summary(["case-a", "case-b", "case-c"])
    candidate = make_summary(["case-a", "case-b"])

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1


def test_extra_candidate_case_fails(tmp_path, monkeypatch):
    baseline = make_summary(["case-a", "case-b"])
    candidate = make_summary(["case-a", "case-b", "case-c"])

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1


def with_infra_errors(summary, case_ids):
    """Mark the first run of each listed case as lost to an API error."""
    for r in summary["results"]:
        if r["case_id"] in case_ids and r["repeat"] == 0:
            r["passed"] = False
            r["infra_error"] = True
    return summary


def test_api_errors_are_not_counted_as_regressions(tmp_path, monkeypatch):
    cases = [f"case-{i}" for i in range(20)]
    baseline = make_summary(cases)
    candidate = make_summary(cases, {c: [True, True] for c in cases})
    candidate = with_infra_errors(candidate, ["case-0"])  # 1 of 40 runs

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 0
    comment = (tmp_path / "results" / "comment.md").read_text(encoding="utf-8")
    assert "PASSED" in comment
    assert "1 of 40" in comment


def test_too_many_api_errors_is_inconclusive(tmp_path, monkeypatch):
    cases = [f"case-{i}" for i in range(10)]
    baseline = make_summary(cases)
    candidate = with_infra_errors(make_summary(cases), cases[:5])

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1
    comment = (tmp_path / "results" / "comment.md").read_text(encoding="utf-8")
    assert "INCONCLUSIVE" in comment
    assert "not a quality verdict" in comment
    assert "Cases that got worse" not in comment


def test_real_failures_still_fail_alongside_api_errors(tmp_path, monkeypatch):
    cases = [f"case-{i}" for i in range(20)]
    baseline = make_summary(cases)
    candidate = make_summary(cases, {"case-1": [False, False]})
    candidate = with_infra_errors(candidate, ["case-0"])

    assert run_gate(tmp_path, monkeypatch, baseline, candidate) == 1
    comment = (tmp_path / "results" / "comment.md").read_text(encoding="utf-8")
    assert "FAILED" in comment
    assert "case-1" in comment
