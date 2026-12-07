# PROGRESS

## Current status
Core platform, 30-case evaluation suite, CI database workflow fixes, Docker verification, load test, documentation, and security/reliability review completed on branch `task8-sdk-demo`.

## Completed (verified)
- Task 1: project-scoped span uniqueness; constraint `uq_project_trace_span` confirmed.
- Task 2: payload limits; 413 behavior tested (1 MB body, 8 MB gzip expansion).
- Task 3: Redis failure handling; 503 + Retry-After tested; Redis restored.
- Task 4: read API bounds; `limit=5000` and `offset=-1` both returned 422.
- Task 5: privacy and redaction (`redact.py`, end-to-end verified in Postgres with `scripts/redaction_e2e.py`).
- Task 6: security review (SHA-256 API keys, project filtering, `XACK + XDEL` stream trimming, `600 req/min` ingest rate limit, `app.prune` retention).
- Task 7: backend automated tests (`84 passed` in `backend/tests/` against Postgres, including bounds/clamping unit tests).
- Task 8: SDK (`agentlens` v0.1.0) and Gemini `demo_agent` end-to-end tracing verified (`invoke_agent`, `chat`, `execute_tool` spans persisted in Postgres).
- Task 9: React + TypeScript dashboard (`tsc -b && vite build` passed; stale key state cleared cleanly on sign-out/empty key).
- Task 10: Evaluation expansion & validation:
  - Expanded `evals/datasets/support_core.yaml` to `30` cases (`version: 2`).
  - Excluded external `429`/`503` backoff sleeps from agent execution latency in `evals/run_eval.py` and documented per-case bootstrap CI resampling.
  - Added deterministic eval unit tests in `evals/test_evals.py` (`21 passed` across `evals/` and `sdk/tests/`).
  - Updated `evals/baseline.json` from clean 2-repeat judged run (`results/candidate_v2_clean.json`): `100.0%` pass rate (`60/60`), 95% CI `100.0%–100.0%`, P95 latency `1,603 ms`, `0` flaky cases.
  - Verified `evals.compare` (`PASSED`) and `evals.calibrate` (`30` labels, `100.0%` agreement, `1.000` Cohen's kappa).
- Task 11: CI, Alembic, Docker, Load Test & Documentation:
  - Added Alembic migration `a1b2c3d4e5f6_project_scoped_span_uniqueness.py` and verified `alembic upgrade head` from scratch on a clean Postgres database creates `uq_project_trace_span`.
  - Updated `.github/workflows/ci.yml` with `postgres` + `redis` services and `alembic upgrade head` for `backend-tests`.
  - Hardened `.github/workflows/eval-gate.yml` with `GEMINI_API_KEY` check and artifact uploads.
  - Verified Docker Compose stack (`postgres`, `redis`, `api`, `worker`), `scripts/smoke_test.py`, `demo_agent`, `scripts/redaction_e2e.py`, and `scripts/load_test.py` (`500/500` HTTP 200, `302.46 req/s`, `3,024.64 spans/s`, `33.46 ms` P95, `0` stream backlog, `+5,000` spans persisted in Postgres).
  - Hardened `backend/app/worker.py` (`kind[:40]`, `model[:100]`) and `backend/app/ingest.py` (`duration_ms >= 0`).
  - Updated `docs/architecture.md` and `README.md` with complete architecture, measured results, quick start, design decisions, and honest limitations.

## Known issues / limitations
- Secrets written as plain prose inside free text (e.g. `"my password is ..."`) are not detected by regex redaction.
- `backend/app/cost.py` uses placeholder pricing (`$0.30` / `$2.50` per 1M input/output tokens default).
- Docker image rebuild (`docker compose up -d --build`) failed locally when pulling base image metadata due to host proxy TLS inspection (`x509: certificate signed by unknown authority`); existing local images were started with `docker compose up -d` and all updated backend code was tested against Postgres via `.venv`.
- GitHub remote PR gate (`eval-gate.yml` failing on degraded PR + passing on healthy PR) and fresh-machine clean clone / demo video still need to be executed on GitHub after pushing.

## Next 3 tasks
1. Push `main` and `task8-sdk-demo` (or open PR to `main`) on GitHub so `ci.yml` runs on GitHub Actions.
2. Verify `eval-gate.yml` on GitHub with a healthy PR (passing) and a degraded-prompt PR (failing + posting comment), and capture the PR screenshot.
3. Record and link the 2–3 minute demo video at the top of `README.md`.

## Environment
- Windows + PowerShell / Git Bash
- Repo: `~/projects/agentlens` (current branch: `task8-sdk-demo`)
- Compose services: `api`, `postgres`, `redis`, `worker`
