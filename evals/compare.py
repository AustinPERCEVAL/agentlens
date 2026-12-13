import argparse
import json
import sys
from pathlib import Path


def case_rates(summary):
    """Per-case pass rates, ignoring runs lost to model API errors."""
    d = {}
    for r in summary["results"]:
        if r.get("infra_error"):
            continue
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
    ap.add_argument(
        "--max-infra-error-rate",
        type=float,
        default=0.10,
        help="share of runs allowed to be lost to API quota/outage errors",
    )
    args = ap.parse_args()

    base = json.loads(
        Path(args.baseline).read_text(encoding="utf-8")
    )
    cand = json.loads(
        Path(args.candidate).read_text(encoding="utf-8")
    )

    base_cases = case_rates(base)
    cand_cases = case_rates(cand)

    total_runs = len(cand["results"])
    infra_errors = sum(1 for r in cand["results"] if r.get("infra_error"))
    infra_rate = infra_errors / total_runs if total_runs else 1.0
    inconclusive = infra_rate > args.max_infra_error_rate

    all_case_ids = {r["case_id"] for r in cand["results"]}
    unscored_cases = sorted(all_case_ids - set(cand_cases))

    drop = base["pass_rate"] - cand["pass_rate"]

    missing_cases = sorted(set(base_cases) - all_case_ids)
    extra_cases = sorted(set(cand_cases) - set(base_cases))

    worse = [
        c for c in sorted(set(base_cases) & set(cand_cases))
        if cand_cases[c] < base_cases[c]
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

    if worse:
        details = [
            f"{c} ({base_cases[c]:.1%} -> {cand_cases[c]:.1%})"
            for c in worse
        ]
        reasons.append(
            "per-case regression detected: " + ", ".join(details)
        )

    if missing_cases:
        reasons.append(
            "candidate is missing baseline cases: "
            + ", ".join(missing_cases)
        )

    if extra_cases:
        reasons.append(
            "candidate contains unexpected cases: "
            + ", ".join(extra_cases)
        )

    if inconclusive:
        # Too many runs never reached the agent's real behaviour, so any
        # pass-rate numbers would be misleading. Block, but say why.
        reasons = [
            f"{infra_errors} of {total_runs} runs hit model API quota or "
            f"availability errors (limit {args.max_infra_error_rate:.0%}). "
            "This is not a quality verdict: re-run the check later or "
            "raise the API quota."
        ]
        status = "INCONCLUSIVE"
    else:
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

    if worse and not inconclusive:
        lines.append("Cases that got worse: " + ", ".join(worse))

    if missing_cases:
        lines.append(
            "Missing candidate cases: " + ", ".join(missing_cases)
        )

    if extra_cases:
        lines.append(
            "Unexpected candidate cases: " + ", ".join(extra_cases)
        )

    if infra_errors:
        lines.append(
            f"Runs skipped because of model API errors: {infra_errors} of {total_runs}"
        )

    if unscored_cases and not inconclusive:
        lines.append(
            "Cases with no scored run (API errors only): "
            + ", ".join(unscored_cases)
        )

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
