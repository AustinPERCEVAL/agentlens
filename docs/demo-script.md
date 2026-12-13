# AgentLens demo video script (2–3 minutes)

Record at 1080p. Do **not** show your `.env`, your API key or your Gemini key on screen. Close any
terminal that printed the key.

Before recording, run `docker compose down -v` (this deletes stored traces) then `docker compose up -d --build --wait`, so the dashboard starts empty and the welcome screen shows.

| Time | Show | Say |
|---|---|---|
| 0:00–0:15 | README title | "AgentLens is observability and a pull-request quality gate for AI agents. An agent can return HTTP 200 and still skip a tool, leak PII or obey a prompt injection. AgentLens catches that." |
| 0:15–0:35 | `http://localhost:5173` welcome screen | "One Docker command starts everything. The welcome screen checks the API is up and tells me the next step." |
| 0:35–0:55 | Terminal: `docker compose run --rm demo` (crop or blur the final key line), paste the key | "This sends thirty agent runs through the real SDK, API, Redis queue and worker. It uses a simulated model, so the numbers are synthetic." |
| 0:55–1:20 | Overview: hover the traffic bars, an ⓘ tip, the busiest tools | "Health, traffic, latency and cost at a glance. Every metric explains itself, and red bars are runs with a failed step." |
| 1:20–1:50 | Click a run in **Recent failures**; Timeline → Graph → Story; click the red step | "Each run opens as a timeline, a call graph or a plain-English story. The failed step tells me exactly why it broke." |
| 1:50–2:05 | `Ctrl+K`, type a tool name; search `lookup_order` on Traces | "I can jump anywhere and search runs by question, tool or trace id." |
| 2:05–2:30 | Evaluations page; open an injection case | "Thirty test cases check tool use, privacy, latency and an LLM judge's verdict. Here the agent refused a prompt injection, and the judge explains why that's right." |
| 2:30–2:50 | GitHub PR #1 checks and its bot comment | "When I deliberately weakened the prompt, the gate failed the PR: pass rate fell from 100% to 25%, naming the cases that broke." |
| 2:50–3:00 | README "Measured Results" | "Every number in the README is measured: 5,000 spans accepted with zero failures, 100 backend tests, and CI that boots the whole stack." |

Upload the video as **Unlisted** on YouTube (or similar), then replace the "Demo video" line at the top of
`README.md` with the link.
