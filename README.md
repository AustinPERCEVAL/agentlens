# AgentLens

[![ci](https://github.com/AustinPERCEVAL/agentlens/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AustinPERCEVAL/agentlens/actions/workflows/ci.yml)

**OpenTelemetry-native observability, PII redaction, and pull-request evaluation gates for AI agents.**

> **Demo video:** _Pending recording/upload — follow the [Quick Start](#quick-start) below to run the full stack locally._

---

## Problem

AI agents fail differently from traditional web services: a request can return HTTP `200` while silently skipping a required tool, hallucinating an order policy, leaking PII, obeying a prompt injection, or regressing in latency after a prompt edit. AgentLens captures nested agent, LLM, and tool spans in PostgreSQL and enforces deterministic + LLM-judged evaluation gates before prompt or dataset changes merge.

---

## Architecture

AgentLens pairs a **runtime telemetry pipeline** with an **offline & CI evaluation gate**:

![AgentLens Architecture](docs/architecture.png)

See [docs/architecture.md](docs/architecture.md) for the updated end-to-end Mermaid diagram covering both pipelines:

1. **SDK & Demo Agent (`sdk/`, `demo_agent/`):** Instruments `@trace_agent`, `@trace_tool`, and `llm_span` via OpenTelemetry (`gen_ai.*` attributes) and exports OTLP/HTTP protobuf batches.
2. **Ingestion API (`backend/app/main.py`, `ingest.py`, `ratelimit.py`):** Authenticates `Bearer` API keys (SHA-256 hashed), enforces per-project rate limits (`600 req/min`, `429 + Retry-After`), validates `1 MB` body / `8 MB` decompressed / `500` span limits, redacts common secrets/PII, and enqueues batches into Redis Streams (`XADD spans`).
3. **Background Worker (`backend/app/worker.py`, `redact.py`, `cost.py`):** Consumes via `XREADGROUP`, recovers stale pending entries via `XAUTOCLAIM`, dead-letters poison messages after `5` failed deliveries (`spans:dead`), computes estimated token costs, and persists spans idempotently into PostgreSQL (`ON CONFLICT DO NOTHING` on `uq_project_trace_span`).
4. **Read API & Dashboard (`backend/app/routes_read.py`, `frontend/`):** Serves project-scoped summary metrics, time series, per-tool/per-model breakdowns, a latency histogram and full-text trace search. The React + TypeScript dashboard (no chart library: hand-built SVG) shows health, traffic, latency and cost, and opens each trace as a timeline, a call graph or a plain-English story, with a span inspector that shows why a step failed.
5. **Evaluation & PR Gate (`evals/`, `.github/workflows/eval-gate.yml`):** Runs `support_core.yaml` across repeats with deterministic checks (`tools_called`, `must_not_call`, `no_pii`, `max_latency_ms`, `contains_any`, `not_contains`) and a Gemini LLM judge, computes per-case bootstrap 95% confidence intervals, compares against `evals/baseline.json`, and fails/comments on PRs that regress.

---

## Screenshots

The dashboard is built to be read by someone who has never used an observability tool: every metric has an ⓘ explanation, failed runs say which step broke and why, and `Ctrl+K` jumps anywhere. Data in these screenshots comes from `docker compose run --rm demo` (simulated model, synthetic numbers).

### Overview: health, traffic, latency, cost
![Overview](docs/screenshots/overview.jpg)

### Traces: every run, step by step
Search by question, tool name or trace id, filter to failed runs, then read the run as a **timeline**, a **call graph** or a plain-English **story**.

![Traces](docs/screenshots/traces.jpg)

| Call graph | Story |
|---|---|
| ![Call graph](docs/screenshots/trace_graph.jpg) | ![Story](docs/screenshots/trace_story.jpg) |

Click any step to see why it failed, its inputs and outputs, tokens, cost and raw attributes:

![Span inspector](docs/screenshots/span_inspector.jpg)

### Evaluations: the committed baseline and the PR gate
![Evaluations](docs/screenshots/evals.jpg)

### How it works, and first-run setup
| Interactive pipeline + glossary | Welcome screen |
|---|---|
| ![How it works](docs/screenshots/guide.jpg) | ![Welcome](docs/screenshots/welcome.jpg) |

---

## Measured Results

All numbers below are measured output from runs of this repository. The environment is stated with each number.

### 1. Evaluation Suite (`support-core` v2)

- **Dataset:** `evals/datasets/support_core.yaml` (`version: 2`, `30` cases covering refunds, returns, cancellations, order tracking, missing orders, general policy, billing disputes, prompt-injection resistance, PII non-echo, and off-topic handling)
- **Baseline run (`evals/baseline.json`):** `2` repeats per case (`60` total judged runs)

| Metric | Measured Baseline (`support-core` v2) |
|---|---:|
| Pass rate | **100.0%** (`60/60`) |
| 95% bootstrap CI (per-case rates) | **100.0% – 100.0%** |
| P95 agent execution latency | **1,603 ms** |
| Flaky cases | **0** (`[]`) |

> Note: Agent execution latency excludes Gemini API `429`/`503` rate-limit backoff sleeps (`15s`/`30s`) inside `evals/run_eval.py`.

### 2. PR Quality Gate (`.github/workflows/eval-gate.yml`)

- **Degraded prompt is blocked:** [PR #1](https://github.com/AustinPERCEVAL/agentlens/pull/1) deliberately weakened the support-agent prompt. The gate failed the check and commented on the PR (pass rate `100.0%` → `25.0%` and `75.0%` on two runs, on dataset v1), naming the cases that got worse.
- **A healthy PR passes:** on [PR #3](https://github.com/AustinPERCEVAL/agentlens/pull/3) the gate ran all 30 v2 cases against Gemini in GitHub Actions and commented **PASSED**: pass rate `100.0%` vs baseline `100.0%`, 95% CI `100.0%–100.0%`, P95 latency `1,507 ms` vs `1,603 ms`.
- **API quota errors are not reported as regressions:** runs that fail with Gemini `429`/`503`/timeout errors are marked `infra_error` and left out of the scores. If more than 10% of runs hit these errors, the gate reports **INCONCLUSIVE** and still blocks the merge. Before this fix, a healthy PR showed a false `45%` pass rate because of rate limiting.

### 3. LLM Judge Calibration (`support-core` v1)

Evaluated by `python -m evals.calibrate` comparing `evals/labels.csv` against `results/latest.json` (`6` cases × `5` repeats):

| Metric | Measured Value |
|---|---:|
| Labelled sample size | **30** (`29 pass`, `1 fail`) |
| Human–Judge agreement | **100.0%** |
| Cohen's kappa | **1.000** |

> Caveat: A 30-item sample with only 1 failure case provides a rough preliminary estimate, not a guarantee of judge accuracy on unseen prompts or edge cases.

### 4. API Ingestion Load Test

Measured with `python scripts/load_test.py --requests 500 --workers 8` (`10` spans/request = `5,000` spans) against local Docker Compose (`api`, `worker`, `postgres`, `redis`).

**Run A: developer laptop (Windows, Docker Desktop)**

| Metric | Measured Value |
|---|---:|
| Successful requests | **500 / 500** (`100%`) |
| HTTP failures / Network errors | **0 / 0** |
| Elapsed time | **1.65 s** |
| Request throughput | **302.46 req/s** |
| Span throughput (API acceptance) | **3,024.64 spans/s** |
| P50 / P95 / P99 / Max latency | **25.03 ms / 33.46 ms / 127.66 ms / 138.12 ms** |

**Run B: Linux cloud container (4 vCPU, 15 GB RAM, Docker 29)**

| Metric | Measured Value |
|---|---:|
| Successful requests | **500 / 500** (`100%`) |
| HTTP failures / Network errors | **0 / 0** |
| Elapsed time | **3.49 s** |
| Request throughput | **143.12 req/s** |
| Span throughput (API acceptance) | **1,431.24 spans/s** |
| P50 / P95 / P99 / Max latency | **46.31 ms / 91.06 ms / 143.15 ms / 151.95 ms** |

In Run B, Redis `XLEN spans` was `0` immediately after the run and `spans:dead` was empty. PostgreSQL gained exactly `+5,000` rows (`119 → 5,119`), so the single worker kept up with this load.

In Run A, five seconds after the load test completed, Redis `XLEN spans` and `XPENDING spans workers` were both `0`, and PostgreSQL `spans` row count increased by exactly `+5,000` (`18,417 -> 23,417`). This benchmark measures local API acceptance throughput and latency rather than synchronous database write latency or production capacity.

### 5. Automated Test Suite

- **Backend (`backend/tests/`):** `100 passed` (auth, project/tenant isolation, OTLP parsing, error details on failed spans, gzip bombs/limits, `1 MB` and `500`-span caps, Redis `503`, rate limiting, redaction, retention pruning, worker field bounds, idempotent DB inserts, trace search, time series and breakdown routes).
- **Evals & SDK (`evals/`, `sdk/tests/`):** `29 passed` (`test_compare.py`, `test_evals.py`, `test_tracing.py`), including gate behaviour when API errors occur.
- **Frontend (`frontend/`):** `npm run lint` and `tsc -b && vite build` are both clean.
- **CI (`.github/workflows/ci.yml`):** backend tests against Postgres and Redis service containers, eval and SDK tests, frontend lint and build, plus a `compose-e2e` job. That job boots the full Docker stack, sends demo traces, runs the one-command `docker compose run --rm demo`, and checks traces reach the read API and dashboard.

---

## Quick Start

You can see traces in about 10 minutes with **only Docker installed**: no Python and no model API key. The Gemini key is only needed for the real LLM agent and the evaluation suite.

### Prerequisites

- Docker with Docker Compose v2
- Optional: Python `3.10+`, only to run the SDK, the real agent or the evals from your machine
- Optional: a Google Gemini API key for `demo_agent.agent` and `evals.run_eval`

### 1. Clone and configure

```bash
git clone https://github.com/AustinPERCEVAL/agentlens.git
cd agentlens
cp .env.example .env
```

### 2. Start everything with one command

```bash
docker compose up -d --build --wait
```

This builds the images and starts PostgreSQL, Redis, a one-shot `migrate` job (Alembic), the API on `:8000`, the worker and the dashboard on `:5173`. `--wait` returns once the services are healthy. Check it:

```bash
docker compose ps          # migrate shows "Exited (0)"; the others show "Up"
curl http://localhost:8000/health
# {"status":"ok"}
```

### 3. Send demo traffic and get an API key (one command)

```bash
docker compose run --rm demo
```

This needs **no Python and no Gemini key**. It creates an API key for the `demo` project, sends 30 simulated agent runs through the real SDK, API, queue and worker, and prints the key at the end. The key is printed **once** and only its SHA-256 hash is stored, so keep it (for example in `.env` as `AGENTLENS_API_KEY=...`) and keep it private.

- More runs with the same key: `docker compose run --rm -e AGENTLENS_API_KEY=al_... demo 80`
- The traffic comes from `demo_agent.offline`: real SDK decorators and tool functions with a **simulated** model, including roughly 1 in 8 simulated timeouts. Its latencies, token counts and costs are synthetic.

### 4. Open the dashboard

Go to `http://localhost:5173`. The welcome screen checks that the API is up, shows the command above, and asks for your `al_...` key. Then explore:

- **Overview:** agent health, traffic, P50/P95 latency, tokens, estimated cost, the busiest tools and recent failures.
- **Traces:** search and filter runs; open one as a timeline, call graph or story; click a step for details. Keys `j`/`k` move between traces and `/` focuses search.
- **Evaluations:** the committed eval baseline, every test case, the agent's answers and the judge's reasons.
- **How it works:** a clickable diagram of the pipeline, everyday commands and a glossary.
- Press `Ctrl+K` anywhere to jump to a page or a trace.

### 5. Optional: send traces from Python on your machine

Use this when you instrument your own agent with the SDK.

```bash
docker compose exec api python -m app.seed   # prints a new al_... key (or reuse the one from step 3)
python -m venv .venv
source .venv/bin/activate            # Git Bash on Windows: source .venv/Scripts/activate
pip install -e ./sdk
export AGENTLENS_API_KEY=al_...
python -m demo_agent.offline 20
```

Set `AGENTLENS_CAPTURE_CONTENT=1` to record agent inputs and tool arguments/results (they are still redacted on the server).

### 6. Optional: the real Gemini agent and evaluations

Set `GEMINI_API_KEY` and `GEMINI_MODEL` (for example `gemini-2.5-flash`) in `.env`, then:

```bash
pip install -r backend/requirements.txt
python -m demo_agent.agent "Can I get a refund for order 1042?"
AGENTLENS_DISABLED=1 python -m evals.run_eval --repeats 2 --sleep 8 --out results/candidate.json
python -m evals.compare --baseline evals/baseline.json --candidate results/candidate.json
```

### 7. Tests

```bash
docker compose exec api python -m pytest -q                                         # backend, against Postgres
python -m pytest evals/test_compare.py evals/test_evals.py sdk/tests/test_tracing.py -q  # no API key needed
cd frontend && npm ci && npm run lint && npm run build
```

### Stop, restart, reset

- `docker compose stop` / `docker compose start`: keeps your traces.
- `docker compose logs -f api worker`: follow the logs.
- `docker compose down -v`: **deletes the Postgres volume and every stored trace**. Only use it on purpose.
- Running the dashboard in dev mode instead: `cd frontend && npm ci && npm run dev`. Set `VITE_API_URL` if the API is not on `localhost:8000`, and add the dashboard's origin to the API's `CORS_ORIGINS`.

---

## Design Decisions

- **OTLP/HTTP + Protobuf over custom JSON:** Standard OpenTelemetry spans (`gen_ai.*` semantic conventions) keep the SDK lightweight and compatible with standard OTel tooling.
- **Redis Streams between API and Postgres:** Decouples fast ingestion (`25 ms` P50) from synchronous database writes, with `XAUTOCLAIM` pending recovery, `5`-attempt dead-lettering (`spans:dead`), and `XACK + XDEL` trimming so the stream stays bounded.
- **Project-scoped idempotency (`uq_project_trace_span`):** Allows safe OTLP retries without duplicate span rows while keeping `(trace_id, span_id)` isolated per project.
- **SHA-256 hashed API keys + mandatory `project_id` filtering:** Raw API keys are never persisted; every read route filters by the authenticated `project_id`.
- **Per-case bootstrap CI (`evals/run_eval.py`):** Resamples per-case pass rates (`2,000` resamples) rather than individual repeats so repeated runs of the same prompt are not treated as independent cases.

---

## Limitations & Scale Plan

- **PII redaction is pattern-based (`backend/app/redact.py`):** Redacts common sensitive keys (`authorization`, `password`, `secret`, `api_key`, tokens), emails, Luhn-valid cards, formatted phone numbers, and common token prefixes (`Bearer`, `eyJ...`, `sk-`, `AKIA`, `gh*_`), but does **not** detect free-form prose secrets (e.g. `"my password is ..."`).
- **Approximate model pricing (`backend/app/cost.py`):** Uses placeholder default pricing (`$0.30` input / `$2.50` output per 1M tokens) unless model-specific rates are configured; displayed costs are estimates, not provider billing invoices.
- **Dashboard aggregates are computed on read:** the overview's time series, breakdowns and search run SQL over `spans` on every refresh. That is fine for local and demo volumes; a large deployment would need pre-aggregated tables or a columnar store.
- **Retention & rate limiting:** Span pruning (`python -m app.prune --days N`) is manual (no background scheduler), read routes (`/api/*`) are not rate-limited, ingest uses a fixed 1-minute Redis window (`600 req/min/project`), and CORS origins default to `localhost:5173` / `5174` (override with the `CORS_ORIGINS` environment variable).
- **Single-worker consumer & local deployment:** Compose runs a single Python worker (`worker-1`) and local Postgres/Redis; scaling horizontally requires multiple worker consumer names, connection pooling, and production TLS/reverse-proxy setup.
- **Evaluation coverage:** `30` synthetic support cases test one demo agent. That is evidence for this agent, not broad reliability.
- **Judge calibration is on dataset v1:** the 30 human labels cover the 6 original cases and contain only 1 failure. The 24 cases added in v2 have not been hand-labelled yet. To extend it, run `python -m evals.label_sheet --results <run.json>`, fill in the `human` column, then run `python -m evals.calibrate --results <run.json> --labels <sheet.csv>`.
- **The PR gate depends on Gemini quota:** on a free-tier key, a 30-case run takes about 15–25 minutes. Heavy rate limiting makes the result INCONCLUSIVE rather than PASSED or FAILED.

---

## More docs

- [docs/architecture.md](docs/architecture.md): architecture diagram
- [docs/demo-script.md](docs/demo-script.md): 2–3 minute demo video script
- [docs/resume-bullets.md](docs/resume-bullets.md): portfolio bullets that use only measured numbers
- [PROGRESS.md](PROGRESS.md): task-by-task completion record and evidence

## Credits & Stack

Built with **FastAPI**, **SQLAlchemy**, **Alembic**, **PostgreSQL**, **Redis Streams**, **OpenTelemetry**, **React + TypeScript + Vite**, and **Google Gemini** (`google-genai`).
