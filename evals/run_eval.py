import argparse
import json
import random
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


def run_with_retry(func, *args, max_attempts=3, slept_ms=None):
    for attempt in range(max_attempts):
        try:
            return func(*args)

        except Exception as e:
            error_text = str(e).upper()

            retryable = any(
                term in error_text
                for term in [
                    "429",
                    "RESOURCE_EXHAUSTED",
                    "503",
                    "UNAVAILABLE",
                    "TIMEOUT",
                ]
            )

            if not retryable or attempt == max_attempts - 1:
                raise

            wait_seconds = 15 * (attempt + 1)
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

            try:
                answer = run_with_retry(
                    support_agent,
                    case["input"],
                    slept_ms=slept_ms,
                )
            except Exception as e:
                answer, error = "", str(e)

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
            })

            print("PASS" if passed else "FAIL", case["id"], rep)
            time.sleep(args.sleep)

    agentlens.shutdown()

    per_case = {}

    for r in rows:
        per_case.setdefault(r["case_id"], []).append(
            1.0 if r["passed"] else 0.0
        )

    case_rates = [
        sum(v) / len(v)
        for v in per_case.values()
    ]

    pass_rate = sum(case_rates) / len(case_rates) if case_rates else 0.0

    lo, hi = bootstrap_ci(case_rates)

    latencies = sorted(r["latency_ms"] for r in rows)
    p95 = latencies[int(0.95 * (len(latencies) - 1))] if latencies else 0.0

    flaky = [
        cid for cid, v in per_case.items()
        if 0 < sum(v) < len(v)
    ]

    summary = {
        "dataset": data["name"],
        "dataset_version": data.get("version"),
        "repeats": args.repeats,
        "pass_rate": pass_rate,
        "ci_low": lo,
        "ci_high": hi,
        "p95_latency_ms": p95,
        "flaky_cases": flaky,
        "results": rows,
    }

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)

    out.write_text(
        json.dumps(summary, indent=2),
        encoding="utf-8"
    )

    print(
        f"pass rate {pass_rate:.1%} "
        f"(95% CI {lo:.1%} to {hi:.1%}), "
        f"p95 latency {p95:.0f} ms, flaky: {flaky}"
    )


if __name__ == "__main__":
    main()
