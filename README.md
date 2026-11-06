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

### Eval Gate Results

The recorded comparison passed the configured evaluation gate.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Pass rate | 100.0% | 100.0% |
| 95% confidence interval | 100.0%–100.0% | 100.0%–100.0% |
| P95 latency | 10,550 ms | 14,714 ms |

Although the gate passed, candidate P95 latency was approximately 39.5% higher than baseline. This latency regression is documented for transparency and should be considered in future optimization.

## LLM Judge Calibration

The LLM judge was calibrated against 30 manually labelled evaluation results from the `support-core` dataset.

- Labelled sample size: 30
- Human-Judge agreement: 100.0%
- Cohen's kappa: 1.000

The judge matched all human labels in this sample. However, the sample size is limited, so these results should be treated as preliminary and not as a guarantee of perfect judge reliability on unseen cases.

## Load Test v2

The API load test is implemented in `scripts/load_test.py`. It sends batches of OpenTelemetry protobuf spans to the AgentLens trace ingestion endpoint.

The test supports configurable request count, worker concurrency, timeout, and JSON report output. It reports successful requests, HTTP failures, network errors, request throughput, span throughput, and P50/P95/P99/max latency.

### Recorded Load Test Results

Test configuration:

- Requests: 500
- Concurrent workers: 8
- Spans per request: 10
- Total spans: 5,000
- Timeout: 30 seconds

Results:

| Metric | Result |
|---|---:|
| Successful requests | 500/500 (100%) |
| HTTP failures | 0 |
| Network errors | 0 |
| Elapsed time | 2.04 seconds |
| Requests per second | 245.22 |
| Successful requests per second | 245.22 |
| Spans per second | 2,452.23 |
| P50 latency | 27.43 ms |
| P95 latency | 58.79 ms |
| P99 latency | 111.83 ms |
| Maximum latency | 124.08 ms |

The test completed with all requests receiving HTTP 200 responses. These measurements represent the tested local workload and should not be interpreted as a guarantee of production capacity.

The JSON report is saved at `results/load_test_latest.json`.

Run the load test using:

```bash
python scripts/load_test.py --requests 500 --workers 8
```

Options:

- `--requests`: Number of requests to send
- `--workers`: Number of concurrent workers
- `--timeout`: Request timeout in seconds
- `--output`: JSON report output path

The endpoint and API key are configured through `AGENTLENS_ENDPOINT` and `AGENTLENS_API_KEY` environment variables.

## Project Structure

```text
agentlens/
├── evals/
│   ├── baseline.json
│   ├── labels.csv
│   ├── calibrate.py
│   └── compare.py
├── scripts/
│   └── load_test.py
├── results/
│   ├── latest.json
│   ├── comment.md
│   ├── retry_test.json
│   ├── stability_test.json
│   └── load_test_latest.json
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