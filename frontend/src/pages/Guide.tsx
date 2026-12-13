import { useState } from 'react'
import { API_URL } from '../lib/api'
import { Icon } from '../components/Icon'
import { CommandLine, CopyButton } from '../components/ui'

type Stage = {
  id: string
  title: string
  sub: string
  color: string
  what: string
  points: string[]
  file: string
}

const STAGES: Stage[] = [
  {
    id: 'sdk', title: 'Your agent', sub: 'agentlens SDK', color: '#9887ef',
    what: 'Decorators wrap your agent, its model calls and its tools. Each one becomes a span with OpenTelemetry GenAI attributes (model, tokens, tool name).',
    points: ['@trace_agent, @trace_tool and llm_span()', 'Spans are batched and sent as OTLP/HTTP protobuf', 'Inputs are only recorded if AGENTLENS_CAPTURE_CONTENT=1'],
    file: 'sdk/agentlens/tracing.py',
  },
  {
    id: 'api', title: 'Ingest API', sub: 'FastAPI · /v1/traces', color: '#338ced',
    what: 'Checks the API key, applies limits, removes secrets and personal data, then hands the batch to a queue and answers fast.',
    points: ['API keys stored only as SHA-256 hashes', '600 requests/min per project (429 + Retry-After)', '1 MB body, 8 MB unzipped, 500 spans per request', 'Emails, cards, phone numbers and tokens are redacted'],
    file: 'backend/app/main.py · ingest.py · redact.py',
  },
  {
    id: 'redis', title: 'Queue', sub: 'Redis Stream', color: '#e0a030',
    what: 'A buffer between fast ingestion and slower database writes, so a traffic burst never slows your agent down.',
    points: ['XADD spans on ingest', 'If Redis is down the API answers 503 + Retry-After', 'Messages that fail 5 times move to spans:dead'],
    file: 'backend/app/main.py',
  },
  {
    id: 'worker', title: 'Worker', sub: 'consumer group', color: '#00b894',
    what: 'Reads batches from the queue, estimates cost from token counts, and writes spans to Postgres exactly once.',
    points: ['XREADGROUP + XAUTOCLAIM to recover stuck messages', 'Idempotent insert on (project, trace, span)', 'Cost = tokens × per-model price'],
    file: 'backend/app/worker.py · cost.py',
  },
  {
    id: 'db', title: 'Database', sub: 'PostgreSQL', color: '#7aa7ff',
    what: 'Every span lives here, scoped to its project. Migrations are managed with Alembic.',
    points: ['Every read query filters by your project', 'python -m app.prune --days N removes old spans'],
    file: 'backend/app/models.py · migrations/',
  },
  {
    id: 'ui', title: 'Dashboard', sub: 'you are here', color: '#c9a7ff',
    what: 'Reads the project-scoped API and turns spans into health, timelines and call graphs. Refreshes every few seconds.',
    points: ['/api/metrics/summary, /timeseries, /breakdown', '/api/traces with search, /api/traces/{id}'],
    file: 'frontend/src/',
  },
]

const GLOSSARY: { term: string; color: string; text: string }[] = [
  { term: 'Trace', color: 'var(--agent)', text: 'One complete agent run, from the user\'s question to the answer. Made of spans.' },
  { term: 'Span', color: 'var(--llm)', text: 'One step inside a trace: the agent itself, a model (LLM) call, or a tool call. Spans nest inside each other.' },
  { term: 'Tool call', color: 'var(--tool)', text: 'When the agent runs one of your functions, for example lookup_order or search_policy.' },
  { term: 'Tokens', color: 'var(--llm)', text: 'The chunks of text a model reads (input) and writes (output). Providers charge per token.' },
  { term: 'P50 / P95', color: 'var(--warn)', text: 'P50 is the typical run time (half are faster). P95 is the slow end: only 5% of runs are slower.' },
  { term: 'Error rate', color: 'var(--bad)', text: 'The share of runs where any step reported an error, such as a model timeout.' },
  { term: 'Redaction', color: 'var(--good)', text: 'Removing secrets and personal data (emails, card numbers, API keys) before anything is stored.' },
  { term: 'Eval gate', color: 'var(--agent)', text: 'A GitHub check that re-runs the test questions on every PR and blocks it if the agent got worse.' },
]

const SNIPPET = `import agentlens
from agentlens import trace_agent, trace_tool, llm_span, record_usage

agentlens.init()  # reads AGENTLENS_API_KEY

@trace_tool
def lookup_order(order_id: str) -> dict:
    ...

@trace_agent("support-agent")
def answer(question: str) -> str:
    with llm_span("gemini-2.5-flash") as span:
        reply = call_your_model(question)
        record_usage(span, reply.input_tokens, reply.output_tokens)
    return reply.text`

export function Guide() {
  const [active, setActive] = useState('api')
  const stage = STAGES.find((s) => s.id === active) ?? STAGES[0]
  const W = 1080
  const nodeW = 150
  const gap = (W - nodeW * STAGES.length) / (STAGES.length - 1)
  const y = 40
  const h = 74

  return (
    <>
      <div className="panel fade-in" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <div>
            <div className="panel-title">How a trace travels</div>
            <div className="panel-sub">Click any stage to see what it does and where the code lives</div>
          </div>
        </div>
        <div className="pipeline" style={{ overflowX: 'auto' }}>
          <svg viewBox={`0 0 ${W} 160`} style={{ minWidth: 760 }}>
            <defs>
              <linearGradient id="pipeG" x1="0" x2="1">
                <stop offset="0" stopColor="#9887ef" />
                <stop offset="0.5" stopColor="#338ced" />
                <stop offset="1" stopColor="#00b894" />
              </linearGradient>
            </defs>
            <path id="pipePath" d={`M${nodeW / 2},${y + h / 2} L${W - nodeW / 2},${y + h / 2}`} stroke="url(#pipeG)" strokeOpacity={0.35} strokeWidth={2} fill="none" />
            {[0, 1, 2, 3, 4].map((i) => (
              <circle key={i} r={4} fill={['#9887ef', '#338ced', '#00b894', '#c9a7ff', '#7aa7ff'][i]}>
                <animateMotion dur="5s" repeatCount="indefinite" begin={`-${i}s`}>
                  <mpath href="#pipePath" />
                </animateMotion>
              </circle>
            ))}
            {STAGES.map((s, i) => {
              const x = i * (nodeW + gap)
              const on = s.id === active
              return (
                <g
                  key={s.id}
                  className={'pipe-node ' + (on ? 'on' : '')}
                  transform={`translate(${x},${y})`}
                  onClick={() => setActive(s.id)}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setActive(s.id)}
                >
                  <rect width={nodeW} height={h} rx={18} fill={on ? 'rgba(40,36,80,0.98)' : 'rgba(18,17,40,0.98)'} stroke={s.color} strokeOpacity={on ? 1 : 0.5} strokeWidth={1.5} />
                  <circle cx={20} cy={22} r={5} fill={s.color} />
                  <text x={34} y={27}>{s.title}</text>
                  <text x={20} y={52} className="sub">{s.sub}</text>
                  <text x={nodeW - 14} y={27} className="sub" textAnchor="end">{i + 1}</text>
                </g>
              )
            })}
          </svg>
        </div>
        <div className="pipe-explain fade-in" key={stage.id}>
          <div>
            <div className="eyebrow" style={{ color: stage.color }}>Stage {STAGES.indexOf(stage) + 1} · {stage.title}</div>
            <p style={{ fontSize: 15, margin: '8px 0 6px' }}>{stage.what}</p>
            <div style={{ color: 'var(--text-3)', fontSize: 12.5 }}>Code: <code>{stage.file}</code></div>
          </div>
          <div>
            <div className="eyebrow">Guarantees</div>
            <ul>{stage.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ marginTop: 0 }}>
        <div className="panel fade-in">
          <div className="panel-head">
            <div>
              <div className="panel-title"><Icon name="docker" /> Everyday commands</div>
              <div className="panel-sub">Run these from the agentlens folder (Git Bash or PowerShell)</div>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><div className="panel-sub" style={{ marginBottom: 6 }}>Start everything (API on {API_URL}, dashboard on :5173)</div><CommandLine cmd="docker compose up -d --build --wait" /></div>
            <div><div className="panel-sub" style={{ marginBottom: 6 }}>Send 30 demo runs and print a new API key</div><CommandLine cmd="docker compose run --rm demo" /></div>
            <div><div className="panel-sub" style={{ marginBottom: 6 }}>Send more runs with the key you already have</div><CommandLine cmd="docker compose run --rm -e AGENTLENS_API_KEY=al_... demo 60" /></div>
            <div><div className="panel-sub" style={{ marginBottom: 6 }}>Follow the logs</div><CommandLine cmd="docker compose logs -f api worker" /></div>
            <div><div className="panel-sub" style={{ marginBottom: 6 }}>Stop (keeps your data)</div><CommandLine cmd="docker compose stop" /></div>
          </div>
        </div>
        <div className="panel fade-in">
          <div className="panel-head">
            <div>
              <div className="panel-title"><Icon name="agent" /> Trace your own agent</div>
              <div className="panel-sub">pip install -e ./sdk, set AGENTLENS_API_KEY, add three decorators</div>
            </div>
            <CopyButton text={SNIPPET} />
          </div>
          <pre className="json" style={{ maxHeight: 'none' }}>{SNIPPET}</pre>
        </div>
      </div>

      <div className="panel fade-in" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <div>
            <div className="panel-title">Words you will see</div>
            <div className="panel-sub">A quick glossary</div>
          </div>
        </div>
        <div className="glossary">
          {GLOSSARY.map((g) => (
            <div className="term" key={g.term}>
              <b><i className="swatch" style={{ background: g.color }} /> {g.term}</b>
              <p>{g.text}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
