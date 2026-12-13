# AgentLens dashboard

React 19 + TypeScript + Vite. No UI or chart library: charts are hand-built SVG, so the bundle stays small and every chart has hover tooltips that explain it.

## Run it

Normally you do not run this directly: `docker compose up -d --build --wait` from the repo root builds it and serves it on http://localhost:5173.

For live-reload development:

```bash
cd frontend
npm ci
npm run dev        # http://localhost:5173, talks to the API on http://localhost:8000
npm run lint
npm run build      # tsc -b && vite build
```

Set `VITE_API_URL` if the API is somewhere else, and add the dashboard's origin to the API's `CORS_ORIGINS`.

## Layout

| Path | What it is |
|---|---|
| `src/App.tsx` | Shell: sidebar, page header, live/pause, `Ctrl+K` palette, `g o/t/e/h` shortcuts |
| `src/pages/` | `Welcome` (first-run setup), `Overview`, `Traces`, `Evals`, `Guide` |
| `src/components/charts.tsx` | Health ring, traffic bars, latency lines, histogram, sparklines |
| `src/components/trace.tsx` | Timeline (waterfall), call graph, story view, span inspector |
| `src/components/Sky.tsx` | Animated background (paused when hidden, static with reduced motion) |
| `src/lib/api.ts` | Typed API client and the `usePolling` hook |
| `src/lib/router.ts` | Tiny hash router, so every trace and span has a shareable link |
| `vite.config.ts` | Bundles `../evals/baseline.json` and the dataset for the Evaluations page |

Colours: agent = violet, LLM = blue, tool = aqua; red, amber and green are reserved for status. The categorical order was chosen to stay distinguishable for colour-blind readers.
