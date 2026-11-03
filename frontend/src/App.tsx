
import { useEffect, useState } from 'react'
import './App.css'

const API = 'http://localhost:8000'

type TraceRow = {
  trace_id: string
  start_time: string
  root_name: string | null
  duration_ms: number | null
  input_tokens: number
  output_tokens: number
  cost_usd: number
  has_error: boolean
  span_count: number
}

type SpanRow = {
  span_id: string
  parent_id: string | null
  name: string
  kind: string
  start_time: string
  duration_ms: number
  status: string
}

type Summary = {
  traces: number
  p50_ms: number
  p95_ms: number
  trace_error_rate: number
  input_tokens: number
  output_tokens: number
  cost_usd: number
}

async function api<T>(path: string, key: string): Promise<T> {
  const res = await fetch(API + path, {
    headers: { Authorization: 'Bearer ' + key },
  })
  if (!res.ok) throw new Error('API error ' + res.status)
  return (await res.json()) as T
}

function Waterfall({ spans }: { spans: SpanRow[] }) {
  if (spans.length === 0) return null
  const starts = spans.map((s) => new Date(s.start_time).getTime())
  const t0 = Math.min(...starts)
  const tEnd = Math.max(...spans.map((s, i) => starts[i] + s.duration_ms))
  const total = Math.max(tEnd - t0, 1)

  const depthOf = (s: SpanRow): number => {
    let depth = 0
    let parent = s.parent_id
    while (parent) {
      const p = spans.find((x) => x.span_id === parent)
      if (!p) break
      depth += 1
      parent = p.parent_id
    }
    return depth
  }

  return (
    <div className="waterfall">
      {spans.map((s, i) => (
        <div className="wf-row" key={s.span_id}>
          <div className="wf-label" style={{ paddingLeft: depthOf(s) * 14 }}>
            {s.name}
          </div>
          <div className="wf-track">
            <div
              className={'wf-bar ' + (s.status === 'error' ? 'err' : s.kind)}
              style={{
                left: ((starts[i] - t0) / total) * 100 + '%',
                width: Math.max((s.duration_ms / total) * 100, 0.5) + '%',
              }}
            />
          </div>
          <div className="wf-ms">{Math.round(s.duration_ms)} ms</div>
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const [key, setKey] = useState(localStorage.getItem('al_key') ?? '')
  const [summary, setSummary] = useState<Summary | null>(null)
  const [traces, setTraces] = useState<TraceRow[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [spans, setSpans] = useState<SpanRow[]>([])
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!key) return
    localStorage.setItem('al_key', key)

    const load = async () => {
      try {
        setError('')
        setSummary(await api<Summary>('/api/metrics/summary', key))
        setTraces(
          await api<TraceRow[]>(
            '/api/traces?limit=50&only_errors=' + onlyErrors,
            key,
          ),
        )
      } catch (e) {
        setError(String(e))
      }
    }

    load()
    const id = setInterval(load, 5000)
    return () => clearInterval(id)
  }, [key, onlyErrors])

  useEffect(() => {
    if (!selected) return
    api<SpanRow[]>('/api/traces/' + selected, key)
      .then(setSpans)
      .catch((e) => setError(String(e)))
  }, [selected, key])

  return (
    <div className="page">
      <h1>AgentLens</h1>
      <input
        className="key"
        placeholder="Paste your API key (al_...)"
        value={key}
        onChange={(e) => setKey(e.target.value.trim())}
      />
      {error && <p className="error">{error}</p>}

      {summary && (
        <div className="cards">
          <div className="card">
            <b>{summary.traces}</b>
            <span>traces</span>
          </div>
          <div className="card">
            <b>{Math.round(summary.p50_ms)} ms</b>
            <span>median latency</span>
          </div>
          <div className="card">
            <b>{Math.round(summary.p95_ms)} ms</b>
            <span>p95 latency</span>
          </div>
          <div className="card">
            <b>{(summary.trace_error_rate * 100).toFixed(1)}%</b>
            <span>traces with errors</span>
          </div>
          <div className="card">
            <b>{summary.input_tokens + summary.output_tokens}</b>
            <span>tokens</span>
          </div>
          <div className="card">
            <b>${summary.cost_usd.toFixed(4)}</b>
            <span>est. cost</span>
          </div>
        </div>
      )}

      <label>
        <input
          type="checkbox"
          checked={onlyErrors}
          onChange={(e) => setOnlyErrors(e.target.checked)}
        />
        {' '}Only traces with errors
      </label>

      <div className="layout">
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Root</th>
              <th>ms</th>
              <th>Spans</th>
              <th>Tokens</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {traces.map((t) => (
              <tr
                key={t.trace_id}
                className={t.trace_id === selected ? 'sel' : ''}
                onClick={() => setSelected(t.trace_id)}
              >
                <td>{new Date(t.start_time).toLocaleTimeString()}</td>
                <td>{t.root_name}</td>
                <td>{Math.round(t.duration_ms ?? 0)}</td>
                <td>{t.span_count}</td>
                <td>{t.input_tokens + t.output_tokens}</td>
                <td>{t.has_error ? 'error' : 'ok'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <h3>{selected ? 'Trace ' + selected.slice(0, 8) : 'Click a trace'}</h3>
          <Waterfall spans={spans} />
        </div>
      </div>
    </div>
  )
}
