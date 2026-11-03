import argparse
import json
import sys
from pathlib import Path


def case_rates(summary):
    d = {}
    for r in summary["results"]:
        d.setdefault(r["case_id"], []).append(
            1.0 if r["passed"] else 0.0
        )
    return {k: sum(v) / len(v) for k, v in d.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline", required=True)
    ap.add_argument("--candidate", required=True)
    ap.add_argument("--max-drop", type=float, default=0.05)
    ap.add_argument("--max-latency-ratio", type=float, default=1.5)
    args = ap.parse_args()

    base = json.loads(
        Path(args.baseline).read_text(encoding="utf-8")
    )
    cand = json.loads(
        Path(args.candidate).read_text(encoding="utf-8")
    )

    base_cases = case_rates(base)
    cand_cases = case_rates(cand)

    drop = base["pass_rate"] - cand["pass_rate"]
    worse = [
        c for c, v in cand_cases.items()
        if v < base_cases.get(c, 1.0)
    ]

    reasons = []

    if drop > args.max_drop:
        reasons.append(
            f"pass rate dropped by {drop:.1%} "
            f"(limit {args.max_drop:.0%})"
        )

    if (
        cand["p95_latency_ms"]
        > base["p95_latency_ms"] * args.max_latency_ratio
    ):
        reasons.append("p95 latency rose more than allowed")

    status = "FAILED" if reasons else "PASSED"

    lines = [
        "### AgentLens eval gate: " + status,
        "",
        "| | baseline | this PR |",
        "|---|---|---|",
        f"| pass rate | {base['pass_rate']:.1%} | {cand['pass_rate']:.1%} |",
        (
            f"| 95% CI | {base['ci_low']:.1%} to {base['ci_high']:.1%} "
            f"| {cand['ci_low']:.1%} to {cand['ci_high']:.1%} |"
        ),
        (
            f"| p95 latency (ms) | {base['p95_latency_ms']:.0f} "
            f"| {cand['p95_latency_ms']:.0f} |"
        ),
        "",
    ]

    if worse:
        lines.append("Cases that got worse: " + ", ".join(worse))

    if cand["flaky_cases"]:
        lines.append(
            "Flaky cases (mixed results across repeats): "
            + ", ".join(cand["flaky_cases"])
        )

    for r in reasons:
        lines.append("- Reason: " + r)

    text = "\n".join(lines)
    print(text)

    Path("results").mkdir(exist_ok=True)
    Path("results/comment.md").write_text(
        text, encoding="utf-8"
    )

    sys.exit(1 if reasons else 0)


if __name__ == "__main__":
    main()
