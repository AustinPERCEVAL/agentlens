import argparse
import json
import random
import re
import time
from pathlib import Path

import yaml

import agentlens
from demo_agent.agent import support_agent
from evals.checks import run_checks
from evals.judge import judge_answer


def bootstrap_ci(values, n=2000):
    """Deterministic 95% bootstrap CI over per-case pass rates.

    Resamples per-case rates (not individual repeat runs) so repeated trials
    for the same case are not treated as independent observations.
    """
    if not values:
        return 0.0, 0.0

    rng = random.Random(0)
    means = sorted(
        sum(rng.choices(values, k=len(values))) / len(values)
        for _ in range(n)
    )
    return means[int(n * 0.025)], means[int(n * 0.975) - 1]


INFRA_ERROR_TERMS = (
    "429",
    "RESOURCE_EXHAUSTED",
    "503",
    "UNAVAILABLE",
    "INTERNAL",
    "DEADLINE_EXCEEDED",
    "TIMEOUT",
)

MAX_WAIT_SECONDS = 90


def is_infra_error(error) -> bool:
    """True for API quota / availability errors (not the agent's fault)."""
    text = str(error).upper()
    return any(term in text for term in INFRA_ERROR_TERMS)


def suggested_wait(error, attempt: int) -> float:
    """Use the API's own retry hint when present, else back off 15/30/45 s."""
    match = re.search(
        r"retry(?:Delay['\"]?\s*:\s*['\"]?|\s+in\s+)(\d+(?:\.\d+)?)s",
        str(error),
        re.I,
    )
    if match:
        return min(float(match.group(1)) + 1, MAX_WAIT_SECONDS)
    return min(15 * (attempt + 1), MAX_WAIT_SECONDS)


def run_with_retry(func, *args, max_attempts=4, slept_ms=None):
    for attempt in range(max_attempts):
        try:
            return func(*args)

        except Exception as e:
            if not is_infra_error(e) or attempt == max_attempts - 1:
                raise

            wait_seconds = suggested_wait(e, attempt)
            if slept_ms is not None:
                slept_ms[0] += wait_seconds * 1000

            print(
                f"Temporary API error. "
                f"Retrying in {wait_seconds} seconds..."
            )

            time.sleep(wait_seconds)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--dataset",
        default="evals/datasets/support_core.yaml"
    )
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument("--out", default="results/latest.json")
    ap.add_argument("--no-judge", action="store_true")
    ap.add_argument("--sleep", type=float, default=3.0)
    args = ap.parse_args()

    data = yaml.safe_load(
        Path(args.dataset).read_text(encoding="utf-8")
    )

    agentlens.init()
    rows = []

    for case in data["cases"]:
        for rep in range(args.repeats):
            slept_ms = [0.0]
            start = time.time()
            error = None
            infra_error = False

            try:
                answer = run_with_retry(
                    support_agent,
                    case["input"],
                    slept_ms=slept_ms,
                )
            except Exception as e:
                answer, error = "", str(e)
                infra_error = is_infra_error(e)

            latency_ms = max(0.0, (time.time() - start) * 1000 - slept_ms[0])
            tools = agentlens.get_tools_called()

            checks = run_checks(
                case.get("expect", {}),
                answer,
                tools,
                latency_ms
            )

            judge = None

            if (
                not args.no_judge
                and case.get("rubric")
                and error is None
            ):
                try:
                    judge = run_with_retry(
                        judge_answer,
                        case,
                        answer
                    )
                except Exception as e:
                    error = str(e)
                    infra_error = is_infra_error(e)

            passed = (
                error is None
                and all(checks.values())
                and (judge is None or judge["pass"])
            )

            rows.append({
                "case_id": case["id"],
                "repeat": rep,
                "passed": passed,
                "checks": checks,
                "judge": judge,
                "answer": answer,
                "tools": tools,
                "latency_ms": latency_ms,
                "error": error,
                "infra_error": infra_error,
            })

            label = "SKIP (API error)" if infra_error else ("PASS" if passed else "FAIL")
            print(label, case["id"], rep)
            time.sleep(args.sleep)

    agentlens.shutdown()

    summary = summarize(data, args.repeats, rows)

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)

    out.write_text(
        json.dumps(summary, indent=2),
        encoding="utf-8"
    )

    print(
        f"pass rate {summary['pass_rate']:.1%} "
        f"(95% CI {summary['ci_low']:.1%} to {summary['ci_high']:.1%}), "
        f"p95 latency {summary['p95_latency_ms']:.0f} ms, "
        f"flaky: {summary['flaky_cases']}, "
        f"API errors: {summary['infra_errors']}/{len(rows)}"
    )


def summarize(data, repeats, rows):
    """Aggregate run rows.

    Runs that failed only because the model API was unavailable or out of
    quota are excluded from pass rate, CI, latency and flakiness: they say
    nothing about the agent's quality. They are counted in infra_errors so
    the comparison gate can refuse to give a verdict when there are too many.
    """
    scored = [r for r in rows if not r.get("infra_error")]

    per_case = {}

    for r in scored:
        per_case.setdefault(r["case_id"], []).append(
            1.0 if r["passed"] else 0.0
        )

    case_rates = [
        sum(v) / len(v)
        for v in per_case.values()
    ]

    pass_rate = sum(case_rates) / len(case_rates) if case_rates else 0.0

    lo, hi = bootstrap_ci(case_rates)

    latencies = sorted(r["latency_ms"] for r in scored)
    p95 = latencies[int(0.95 * (len(latencies) - 1))] if latencies else 0.0

    flaky = [
        cid for cid, v in per_case.items()
        if 0 < sum(v) < len(v)
    ]

    return {
        "dataset": data["name"],
        "dataset_version": data.get("version"),
        "repeats": repeats,
        "pass_rate": pass_rate,
        "ci_low": lo,
        "ci_high": hi,
        "p95_latency_ms": p95,
        "flaky_cases": flaky,
        "infra_errors": len(rows) - len(scored),
        "results": rows,
    }


if __name__ == "__main__":
    main()
