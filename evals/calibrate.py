import argparse
import json
import csv
from pathlib import Path

RESULTS_FILE = Path("results/latest.json")
LABELS_FILE = Path("evals/labels.csv")


def cohen_kappa(human, judge):
    total = len(human)

    if total == 0:
        return 0.0

    observed = sum(h == j for h, j in zip(human, judge)) / total

    human_pass = sum(h == "pass" for h in human) / total
    human_fail = sum(h == "fail" for h in human) / total

    judge_pass = sum(j == "pass" for j in judge) / total
    judge_fail = sum(j == "fail" for j in judge) / total

    expected = human_pass * judge_pass + human_fail * judge_fail

    if expected == 1:
        return 1.0 if observed == 1 else 0.0

    return (observed - expected) / (1 - expected)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", type=Path, default=RESULTS_FILE)
    ap.add_argument("--labels", type=Path, default=LABELS_FILE)
    args = ap.parse_args()

    with open(args.results, "r", encoding="utf-8") as file:
        data = json.load(file)

    results = data["results"]

    with open(args.labels, "r", encoding="utf-8") as file:
        labels = list(csv.DictReader(file))

    result_lookup = {}

    for item in results:
        key = (item["case_id"], int(item["repeat"]))
        result_lookup[key] = item

    human_labels = []
    judge_labels = []

    for label in labels:
        key = (label["case_id"], int(label["repeat"]))

        if key not in result_lookup:
            print(f"Warning: Missing result for {key}")
            continue

        result = result_lookup[key]

        human = label["human"].strip().lower()

        if human not in ("pass", "fail"):
            continue  # not labelled yet

        if not result.get("judge"):
            print(f"Warning: no judge verdict for {key} (skipped)")
            continue

        judge = "pass" if result["judge"]["pass"] else "fail"

        human_labels.append(human)
        judge_labels.append(judge)

    total = len(human_labels)

    if total == 0:
        print("No matching labelled results found.")
        return

    agreement = sum(
        h == j for h, j in zip(human_labels, judge_labels)
    ) / total

    kappa = cohen_kappa(human_labels, judge_labels)

    print("\nJudge Calibration Results")
    print("------------------------")
    print(f"Labelled sample size: {total}")
    print(f"Agreement: {agreement * 100:.1f}%")
    print(f"Cohen's kappa: {kappa:.3f}")


if __name__ == "__main__":
    main()
