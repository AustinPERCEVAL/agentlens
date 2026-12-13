# AgentLens demo video script (2–3 minutes)

Record at 1080p. Before you start, run `docker compose up -d --build --wait`, seed a key, and open
`http://localhost:5173` with the key pasted. Do **not** show your `.env`, your API key or your Gemini key
on screen. Close any terminal that printed the key.

| Time | Show | Say |
|---|---|---|
| 0:00–0:15 | README title | "AgentLens is observability and a pull-request quality gate for AI agents. An agent can return HTTP 200 and still skip a tool, leak PII or obey a prompt injection. AgentLens catches that." |
| 0:15–0:40 | `docs/architecture.png` | "The SDK emits OpenTelemetry spans. A FastAPI endpoint authenticates them and queues them on Redis Streams. A worker redacts secrets and PII, estimates cost and writes them to Postgres idempotently." |
| 0:40–1:10 | Terminal: `python -m demo_agent.agent "Can I get a refund for order 1042?"` (or `python -m demo_agent.offline 20`), then the dashboard | "Here's a live agent run. The trace shows up within seconds, with the agent span, each LLM call and each tool call." |
| 1:10–1:35 | Click a trace, then a `chat` span, then tick **Errors only** | "The waterfall shows where the time went. Span details show the model, tokens and estimated cost. The errors filter isolates failed runs." |
| 1:35–2:05 | `evals/datasets/support_core.yaml`, then `python -m evals.compare ...` output | "Thirty test cases check tool use, forbidden actions, PII and latency, plus an LLM judge calibrated against human labels. Results include a bootstrap confidence interval and flaky-case detection." |
| 2:05–2:40 | GitHub PR #1 checks and its bot comment | "When I deliberately weakened the prompt, the gate failed the PR and commented that the pass rate fell from 100% to 25%, naming the cases that broke. API quota errors are reported as inconclusive, not as regressions." |
| 2:40–2:55 | README "Measured Results" | "Every number in the README is measured: 5,000 spans accepted with zero failures, 84 backend tests, and CI that boots the whole stack." |

Upload the video as **Unlisted** on YouTube (or similar), then replace the "Demo video" line at the top of
`README.md` with the link.
