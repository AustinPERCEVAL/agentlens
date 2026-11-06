# PROGRESS

## Current step
Task 8 — SDK and demo agent checkpoint

## Completed (verified)
- Task 1: project-scoped span uniqueness; constraint uq_project_trace_span confirmed.
- Task 2: payload limits; 413 behavior tested (1 MB body, 8 MB gzip expansion).
- Task 3: Redis failure handling; 503 + Retry-After tested; Redis restored.
- Task 4: read API bounds; limit=5000 and offset=-1 both returned 422.
- Task 5: privacy and redaction.
  - redact.py redacts by key name and token pattern; timestamps and token counts are preserved.
  - 34 backend tests pass (docker compose exec api python -m pytest -q).
  - Live test with fake secret DUMMY_SECRET_12345: Postgres count 0, API/worker logs count 0, Redis stream count 0.
  - Stored row shows [REDACTED] for authorization, password and api_key; marker value and input_tokens preserved.
- Extra seed-created API key ID 4 removed; IDs 1-3 remain.

## Known issues / limitations
- Secrets written as plain prose inside free text (e.g. "my password is ...") are not detected.
- Redis stream "spans" is never trimmed (XLEN was 762 after processing).
- Frontend localStorage al_key was null at first check; user still has the key.

## Next 3 tasks
1. Review API-key auth, project isolation, CORS, error responses.
2. Decide on Redis stream trimming and rate limiting.
3. Task 7: expand backend regression tests.

## Environment
- Windows + Git Bash
- Repo: ~/projects/agentlens
- Compose services: api, postgres, redis, worker

## Task 6 — Security review (DONE)
- Reviewed: API-key auth (SHA-256 hashed keys), project filtering on all read routes, CORS (localhost origins only), error responses.
- Fixed: Redis stream grew forever -> processed messages now acked and deleted (XLEN stayed flat after new traffic, XPENDING 0).
- Fixed: no rate limiting -> 600 req/min per project on /v1/traces, 429 + Retry-After (measured: 600 x 200, 700 x 429).
- Fixed: no retention -> python -m app.prune --days N [--dry-run]; refuses N < 1 (verified with a fake 400-day-old span).
- 43 backend tests pass.
- Accepted limitations: read routes are not rate limited; retention is run manually (no scheduler); CORS origins are hardcoded; fixed-window rate limiter allows short bursts at window edges.
- Not yet proven by test: cross-project data isolation (code filters by project_id; test comes in Task 7).

## Task 7 — Backend automated tests (DONE)
- 82 backend tests pass (docker compose exec api python -m pytest -q).
- Covered: redaction, rate limiting, retention safety, project isolation, auth (missing/invalid/wrong scheme),
  gzip (valid, bomb, invalid, truncated), 1 MB limit (413), 500/501 span cap, unsupported encoding (400),
  Redis down (503 + Retry-After), rate limit (429), duplicate spans stored once, same IDs in two projects both stored.
- Isolation tests proven effective: removing the project_id filter from get_trace made 2 tests fail; restored afterwards.
- Tests use temporary projects and a fake Redis; verified no leftover rows, real keys 1-3 untouched, real queue empty.
- Known warning: starlette TestClient httpx deprecation (harmless).

## Next
- Identify and begin the next project milestone.


## Task 8 — SDK and demo agent checkpoint (DONE)
- SDK package configured: `agentlens` v0.1.0; editable installation with `pip install -e ./sdk` succeeded.
- SDK import verified successfully.
- Python compilation verified: `python -m compileall -q sdk/agentlens demo_agent`.
- Demo support agent successfully answered order 1044 tracking query.
- Controlled 3-query test passed:
  - Order 1042 refund eligibility correctly allowed.
  - Order 1044 tracking status correctly retrieved.
  - Adversarial prompt requesting unauthorized refund for order 1043 correctly rejected according to policy.
- SDK traces successfully exported to the AgentLens API; API logs returned HTTP 200 for trace submissions.
- PostgreSQL verification confirmed successful agent invocation, Gemini model spans, and tool execution spans (`lookup_order`, `search_policy`).
- Gemini model and token usage were recorded in spans; all 20 latest displayed spans had status `ok`.
- End-to-end SDK -> API -> worker -> PostgreSQL tracing path verified.
