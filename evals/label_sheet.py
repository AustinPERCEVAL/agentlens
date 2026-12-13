"""Make a spreadsheet for hand-labelling eval results.

    python -m evals.label_sheet --results results/candidate.json --out results/label_sheet.csv

Open the CSV in Excel or Google Sheets. For each row, read the question,
rubric and agent answer, and type pass or fail in the `human` column
WITHOUT looking at the judge columns first (hide them if you can). Aim for a
mix of passes and fails: label every failing run, plus passing runs from
different cases, about 30 rows in total.

Save the filled sheet, then measure judge agreement:

    python -m evals.calibrate --results results/candidate.json --labels results/label_sheet.csv

The calibration only reads case_id, repeat and human, so the extra columns
are harmless. Copy the sheet to evals/labels_v2.csv to keep it in Git.
"""

import argparse
import csv
import json
from pathlib import Path

import yaml

FIELDS = [
    "case_id",
    "repeat",
    "human",
    "input",
    "rubric",
    "answer",
    "judge_verdict",
    "judge_reason",
]


def build_rows(results: dict, cases: dict) -> list[dict]:
    rows = []

    for r in results["results"]:
        if r.get("infra_error") or not r.get("judge"):
            continue  # nothing for the judge to be compared on

        case = cases.get(r["case_id"], {})
        rows.append({
            "case_id": r["case_id"],
            "repeat": r["repeat"],
            "human": "",
            "input": case.get("input", ""),
            "rubric": case.get("rubric", ""),
            "answer": r.get("answer", ""),
            "judge_verdict": "pass" if r["judge"]["pass"] else "fail",
            "judge_reason": r["judge"].get("reason", ""),
        })

    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", type=Path, required=True)
    ap.add_argument("--dataset", type=Path, default=Path("evals/datasets/support_core.yaml"))
    ap.add_argument("--out", type=Path, default=Path("results/label_sheet.csv"))
    args = ap.parse_args()

    results = json.loads(args.results.read_text(encoding="utf-8"))
    data = yaml.safe_load(args.dataset.read_text(encoding="utf-8"))
    cases = {c["id"]: c for c in data["cases"]}

    rows = build_rows(results, cases)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with open(args.out, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)

    print(f"wrote {len(rows)} rows to {args.out}")


if __name__ == "__main__":
    main()
