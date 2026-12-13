# Resume bullets (every number is measured; see README "Measured Results")

Pick 3–4. Re-check numbers against the README before sending, and update them if you re-run anything.

- Built **AgentLens**, an OpenTelemetry-native observability and evaluation platform for AI agents (FastAPI, Redis Streams, PostgreSQL, React/TypeScript, Gemini). It captures nested agent, LLM and tool spans with token and cost data.
- Designed an asynchronous ingestion pipeline (OTLP/protobuf → Redis Streams → worker → Postgres) that accepted **5,000 spans across 500 concurrent requests with 0 failures** (P95 API latency **33 ms** on a laptop). It persists idempotently and has dead-letter recovery.
- Built a CI evaluation gate. It runs a **30-case** agent test suite with deterministic checks and an LLM judge, computes bootstrap 95% confidence intervals, and **blocked a deliberately degraded prompt PR** (pass rate 100% → 25%) with an automated PR comment.
- Calibrated the LLM judge against **30 human labels (100% agreement, Cohen's κ = 1.0** on a small, mostly-pass sample). Separated API quota errors from real regressions to remove false gate failures.
- Hardened the multi-tenant API: SHA-256 hashed keys, project isolation proven by tests, payload/gzip-bomb limits, per-project rate limiting and secret/PII redaction. Backed by **100 backend tests** and CI that boots the full Docker stack end to end.

Be ready to explain in interviews:
- Why the CI resamples per-case pass rates rather than individual runs.
- Why the load test measures API acceptance, not database write latency.
- The limits: pattern-based redaction, placeholder pricing, and a small calibration sample.
