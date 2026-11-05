# AgentLens

AgentLens is an evaluation and monitoring system for AI agents. It helps measure agent reliability, track performance, detect failures, and compare changes before deployment.

## Project Overview

AgentLens evaluates AI agent behavior using a dataset of test cases. It checks whether agents follow expected behavior, use the correct tools, avoid prohibited actions, and meet latency requirements.

## Evaluation Dataset

- Dataset: `support-core`
- Dataset version: 1
- Test cases: 6
- Repeated evaluations: 5
- Total evaluated results: 30

## Evaluation Metrics

AgentLens tracks the following metrics:

- Pass rate
- Confidence interval
- P95 latency
- Flaky cases
- Tool usage checks
- Prohibited tool call checks
- PII checks
- LLM judge verdicts

## Baseline and Candidate Comparison

A baseline evaluation was saved in `evals/baseline.json`.

The candidate evaluation is compared against the baseline using the evaluation comparison gate. The gate checks whether candidate performance remains within the configured latency threshold.

## LLM Judge Calibration

The LLM judge was calibrated against 30 manually labelled evaluation results from the `support-core` dataset.

- Labelled sample size: 30
- Human-Judge agreement: 100.0%
- Cohen's kappa: 1.000

The judge matched all human labels in this sample. However, the sample size is limited, so these results should be treated as preliminary and not as a guarantee of perfect judge reliability on unseen cases.

## Project Structure

```text
agentlens/
├── evals/
│   ├── baseline.json
│   ├── labels.csv
│   ├── calibrate.py
│   └── compare.py
├── results/
│   ├── latest.json
│   └── comment.md
└── README.md
```
## Screenshots

### Dashboard
![AgentLens Dashboard](docs/screenshots/dashboard.png)

### Performance Metrics
![Performance Metrics](docs/screenshots/performance_metrics.png)

### Trace Explorer
![Trace Explorer](docs/screenshots/trace_explorer.png)

### Trace Waterfall
![Trace Waterfall](docs/screenshots/trace_waterfall.png)
