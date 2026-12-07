# AgentLens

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
4. **Read API & Dashboard (`backend/app/routes_read.py`, `frontend/`):** Serves project-scoped summary metrics, trace search/error filtering, span waterfalls, and span attribute inspection in React + TypeScript.
5. **Evaluation & PR Gate (`evals/`, `.github/workflows/eval-gate.yml`):** Runs `support_core.yaml` across repeats with deterministic checks (`tools_called`, `must_not_call`, `no_pii`, `max_latency_ms`, `contains_any`, `not_contains`) and a Gemini LLM judge, computes per-case bootstrap 95% confidence intervals, compares against `evals/baseline.json`, and fails/comments on PRs that regress.

---

## Screenshots

### Dashboard & Performance Metrics
![AgentLens Dashboard](docs/screenshots/dashboard.png)

![Performance Metrics](docs/screenshots/performance_metrics.png)

### Trace Explorer & Waterfall
![Trace Explorer](docs/screenshots/trace_explorer.png)

![Trace Waterfall](docs/screenshots/trace_waterfall.png)

---

## Measured Results

All numbers below were measured locally against the repository state in this branch (`task8-sdk-demo`):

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

### 2. LLM Judge Calibration (`support-core` v1)

Evaluated by `python -m evals.calibrate` comparing `evals/labels.csv` against `results/latest.json` (`6` cases × `5` repeats):

| Metric | Measured Value |
|---|---:|
| Labelled sample size | **30** (`29 pass`, `1 fail`) |
| Human–Judge agreement | **100.0%** |
| Cohen's kappa | **1.000** |

> Caveat: A 30-item sample with only 1 failure case provides a rough preliminary estimate, not a guarantee of judge accuracy on unseen prompts or edge cases.

### 3. API Ingestion Load Test

Measured with `python scripts/load_test.py --requests 500 --workers 8` (`10` spans/request = `5,000` spans) against local Docker Compose (`api`, `worker`, `postgres`, `redis`):

| Metric | Measured Value |
|---|---:|
| Successful requests | **500 / 500** (`100%`) |
| HTTP failures / Network errors | **0 / 0** |
| Elapsed time | **1.65 s** |
| Request throughput | **302.46 req/s** |
| Span throughput (API acceptance) | **3,024.64 spans/s** |
| P50 / P95 / P99 / Max latency | **25.03 ms / 33.46 ms / 127.66 ms / 138.12 ms** |

Five seconds after the load test completed, Redis `XLEN spans` and `XPENDING spans workers` were both `0`, and PostgreSQL `spans` row count increased by exactly `+5,000` (`18,417 -> 23,417`). This benchmark measures local API acceptance throughput and latency rather than synchronous database write latency or production capacity.

### 4. Automated Test Suite

- **Backend (`backend/tests/`):** `84 passed` (auth, project/tenant isolation, OTLP parsing, gzip bombs/limits, `1 MB` and `500`-span caps, Redis `503`, rate limiting, redaction, retention pruning, worker field bounds, idempotent DB inserts).
- **Evals & SDK (`evals/`, `sdk/tests/`):** `21 passed` (`test_compare.py`, `test_evals.py`, `test_tracing.py`).
- **Frontend (`frontend/`):** `tsc -b && vite build` succeeded cleanly.

---

## Quick Start

### Prerequisites

- Docker & Docker Compose
- Python `3.12+` and Node.js `20+` (for running the demo agent, evals, and frontend locally)
- A Google Gemini API key (only needed for running `demo_agent` or `evals.run_eval`)

### 1. Clone and configure environment

```bash
git clone https://github.com/AustinPERCEVAL/agentlens.git
cd agentlens
cp .env.example .env
```

Edit `.env` to set `GEMINI_API_KEY` and `GEMINI_MODEL` (for example `gemini-2.5-flash` or `gemini-flash-latest`).

### 2. Start PostgreSQL, Redis, API, and Worker

```bash
docker compose up -d
```

Verify the API is healthy:

```bash
curl http://localhost:8000/health
# {"status":"ok"}
```

> **Note:** `api` automatically ensures database tables exist on startup (`python -m app.init_db`). If you manage schema revisions manually against an empty database, you can also run `docker compose exec api python -m alembic upgrade head`. To stop services without deleting stored traces, run `docker compose stop` (avoid `docker compose down -v` unless you want to wipe the Postgres volume).

### 3. Seed a project and API key

```bash
docker compose exec api python -m app.seed
```

Copy the printed `al_...` key into `.env` as `AGENTLENS_API_KEY=...`.

### 4. Install Python dependencies and SDK

```bash
python -m venv .venv
# Linux/macOS/Git Bash:
source .venv/Scripts/activate  # or: source .venv/bin/activate
pip install -r backend/requirements.txt
pip install -e ./sdk
```

### 5. Send traces and open the Dashboard

Send a smoke trace or run the demo customer-support agent:

```bash
python scripts/smoke_test.py
python -m demo_agent.agent "Can I get a refund for order 1042?"
```

Start the React dashboard:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`, paste your `AGENTLENS_API_KEY` (`al_...`) in the API Authentication bar, and inspect the metrics, trace explorer, waterfall, and span details.

### 6. Run tests and evaluations

```bash
# Unit + DB integration tests (with Postgres running)
cd backend && python -m pytest -q
cd ..

# Eval gate & SDK unit tests (no API key required)
python -m pytest evals/test_compare.py evals/test_evals.py sdk/tests/test_tracing.py -q

# Optional: run evaluation suite (requires GEMINI_API_KEY)
AGENTLENS_DISABLED=1 python -m evals.run_eval --repeats 2 --sleep 8 --out results/candidate.json
python -m evals.compare --baseline evals/baseline.json --candidate results/candidate.json
```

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
- **Retention & rate limiting:** Span pruning (`python -m app.prune --days N`) is manual (no background scheduler), read routes (`/api/*`) are not rate-limited, ingest uses a fixed 1-minute Redis window (`600 req/min/project`), and CORS origins are currently hardcoded to `localhost:5173` / `5174`.
- **Single-worker consumer & local deployment:** Compose runs a single Python worker (`worker-1`) and local Postgres/Redis; scaling horizontally requires multiple worker consumer names, connection pooling, and production TLS/reverse-proxy setup.
- **Evaluation coverage:** `30` synthetic support cases validate the demo agent cleanly, and GitHub PR gate enforcement (`eval-gate.yml`) should be verified directly on a live pull request once pushed with `GEMINI_API_KEY` and `GEMINI_MODEL` configured in repository secrets/variables.

---

## Credits & Stack

Built with **FastAPI**, **SQLAlchemy**, **Alembic**, **PostgreSQL**, **Redis Streams**, **OpenTelemetry**, **React + TypeScript + Vite**, and **Google Gemini** (`google-genai`).
