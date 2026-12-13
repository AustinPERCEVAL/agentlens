# PROGRESS

## Current status
Tasks 1–15 are implemented with evidence (see below). Remaining items need Austin: demo video, optional v2 judge labels, and merging PR #3.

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

## Tasks 8–15 completion pass (PR #3, branch `claude/project-thread-6aoau3`, Dec 13 2026)
Builds on `task8-sdk-demo` (PR #2). Evidence comes from a Linux cloud container (Docker 29, 4 vCPU) and GitHub Actions.
- Task 8 (SDK + demo): `demo_agent.offline` sends real SDK spans with a simulated model and needs no Gemini key. 24 traces went through API, Redis, worker and Postgres; Redis backlog was 0.
- Task 9 (dashboard): added loading, empty, wrong-key and API-unreachable states, plus a LIVE/OFFLINE badge. Fixed an existing lint error. Checked the waterfall, span details, errors-only filter and 390px width in a browser.
- Task 10–11 (eval + gate): the PR #2 gate run failed a healthy change (45%) because of Gemini 429/503 errors. Those runs are now `infra_error` and left out of the scores. More than 10% of them gives INCONCLUSIVE (still blocks). 26 eval and SDK tests pass. Degraded-prompt blocking is already proven on PR #1. A healthy PR passes: the eval-gate on PR #3 commented PASSED (30 cases, 100.0% vs 100.0%, P95 1,507 ms vs 1,603 ms).
- Task 12 (packaging/CI): `docker compose up -d --build --wait` starts postgres, redis, migrate (Alembic, stamps old `init_db` databases), api, worker and dashboard (:5173). The CI `compose-e2e` job boots the stack and checks that traces reach the read API. The CI run on PR #3 is green.
- Task 13 (load test, Run B): 500/500 OK, 143.12 req/s, 1,431.24 spans/s, P95 91.06 ms. Postgres gained exactly +5,000 rows; `XLEN spans` 0, DLQ empty.
- Task 14 (docs): README quick start without an API key, measured gate and load results, `docs/demo-script.md`, `docs/resume-bullets.md`.
- Task 15 (fresh clone): cloned from GitHub and followed only the README. Stack healthy, 20 offline traces showed in the API and dashboard, and backend tests passed (84). A git-history scan found no real keys.

## Known issues / limitations
- Secrets written as plain prose inside free text (e.g. `"my password is ..."`) are not detected by regex redaction.
- `backend/app/cost.py` uses placeholder pricing (`$0.30` / `$2.50` per 1M input/output tokens default).
- On networks with TLS inspection (corporate proxy), `docker compose build` can fail with `x509`/`CERTIFICATE_VERIFY_FAILED`. Clean builds are verified in GitHub Actions (`compose-e2e`).

## Remaining (needs Austin)
1. Record the 2–3 minute demo video using `docs/demo-script.md`, upload it as Unlisted and put the link at the top of README.
2. Optional: hand-label results for the 24 cases added in v2 and re-run `python -m evals.calibrate` (the current calibration covers v1 only).
3. Merge PR #3 (which includes PR #2), then close PR #2.

## Environment
- Windows + PowerShell / Git Bash
- Repo: `~/projects/agentlens` (current branch: `task8-sdk-demo`)
- Compose services: `api`, `postgres`, `redis`, `worker`
