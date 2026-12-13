
import { useEffect, useState } from 'react'
import './App.css'

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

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
  model: string | null
  input_tokens: number
  output_tokens: number
  cost_usd: number
  attributes: Record<string, unknown>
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

function describeStatus(status: number): string {
  if (status === 401) return 'That API key was not accepted. Check it and try again.'
  if (status === 429) return 'Too many requests. Retrying automatically.'
  if (status >= 500) return 'The API had a problem (HTTP ' + status + '). Retrying automatically.'
  return 'API request failed (HTTP ' + status + ').'
}

function describeError(e: unknown): string {
  if (e instanceof TypeError) {
    return 'Cannot reach the API at ' + API + '. Is it running?'
  }
  return e instanceof Error ? e.message : String(e)
}

async function api<T>(path: string, key: string): Promise<T> {
  const res = await fetch(API + path, {
    headers: { Authorization: 'Bearer ' + key },
  })

  if (!res.ok) throw new Error(describeStatus(res.status))

  return (await res.json()) as T
}

function Waterfall({
  spans,
  loading,
  selectedSpanId,
  onSelect,
}: {
  spans: SpanRow[]
  loading: boolean
  selectedSpanId: string | null
  onSelect: (span: SpanRow) => void
}) {
  if (loading) {
    return <div className="empty">Loading spans…</div>
  }

  if (spans.length === 0) {
    return <div className="empty">This trace has no spans yet.</div>
  }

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
        <div
          className={`wf-row ${selectedSpanId === s.span_id ? 'selected' : ''}`}
          key={s.span_id}
          onClick={() => onSelect(s)}
        >
          <div
            className="wf-label"
            style={{ paddingLeft: depthOf(s) * 20 }}
          >
            {depthOf(s) > 0 ? '↳ ' : '▸ '}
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
  const [spansFor, setSpansFor] = useState<{ traceId: string; rows: SpanRow[] } | null>(null)
  const [selectedSpan, setSelectedSpan] = useState<SpanRow | null>(null)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [activePage, setActivePage] = useState<'dashboard' | 'traces'>('dashboard')

  useEffect(() => {
    if (!key) {
      localStorage.removeItem('al_key')
      return
    }

    localStorage.setItem('al_key', key)

    const load = async () => {
      try {

        setSummary(await api<Summary>('/api/metrics/summary', key))

        setTraces(
          await api<TraceRow[]>(
            '/api/traces?limit=50&only_errors=' + onlyErrors,
            key,
          ),
        )
        setError('')
      } catch (e) {
        setError(describeError(e))
      }
    }

    load()

    const id = setInterval(load, 5000)

    return () => clearInterval(id)
  }, [key, onlyErrors])

  useEffect(() => {
    if (!selected) return

    let cancelled = false

    api<SpanRow[]>('/api/traces/' + selected, key)
      .then((rows) => {
        if (!cancelled) setSpansFor({ traceId: selected, rows })
      })
      .catch((e) => {
        if (!cancelled) setError(describeError(e))
      })

    return () => {
      cancelled = true
    }
  }, [selected, key])

  const connected = Boolean(key) && !error && summary !== null
  const loading = Boolean(key) && !error && summary === null
  const spans = selected && spansFor?.traceId === selected ? spansFor.rows : []
  const spansLoading = selected !== null && spansFor?.traceId !== selected

  const changeKey = (value: string) => {
    setKey(value)
    setError('')

    if (!value) {
      setSummary(null)
      setTraces([])
      setSelected(null)
      setSpansFor(null)
      setSelectedSpan(null)
    }
  }

  const filteredTraces = traces.filter((t) => {
    const query = search.toLowerCase()

    return (
      (t.root_name ?? '').toLowerCase().includes(query) ||
      t.trace_id.toLowerCase().includes(query)
    )
  })

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">A</div>
          <div>
            <div className="brand-name">AgentLens</div>
            <div className="brand-subtitle">AI OBSERVABILITY</div>
          </div>
        </div>

        <div className="nav-section">WORKSPACE</div>

        <button
          className={`nav-item ${activePage === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActivePage('dashboard')}
        >
          <span className="nav-icon">▦</span>
          Dashboard
        </button>

        <button
          className={`nav-item ${activePage === 'traces' ? 'active' : ''}`}
          onClick={() => setActivePage('traces')}
        >
          <span className="nav-icon">⌕</span>
          Trace Explorer
        </button>

        <div className="nav-item">
          <span className="nav-icon">◈</span>
          Evaluations
          <span className="nav-soon">SOON</span>
        </div>

        <div className="nav-item">
          <span className="nav-icon">▤</span>
          Datasets
          <span className="nav-soon">SOON</span>
        </div>

        <div className="sidebar-bottom">
          <div className="connection-indicator">
            <span className={connected ? 'status-dot online' : 'status-dot'} />
            {connected ? 'Connected to API' : 'API disconnected'}
          </div>

          <div className="sidebar-version">AgentLens MVP · v1.0</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <div className="breadcrumb">
              Workspace / {activePage === 'dashboard' ? 'Overview' : 'Trace Explorer'}
            </div>

            <h1>{activePage === 'dashboard' ? 'Dashboard' : 'Trace Explorer'}</h1>

            <p className="page-description">
              {activePage === 'dashboard'
                ? 'Monitor your AI agents, traces, performance, and costs.'
                : 'Inspect individual AI agent executions, spans, and trace details.'}
            </p>
          </div>

          <div className="topbar-right">
            <div className={connected ? 'live-badge' : 'live-badge offline'}>
              <span className={connected ? 'status-dot online' : 'status-dot'} />
              {connected ? 'LIVE' : 'OFFLINE'}
            </div>
          </div>
        </header>

        <section className="api-section">
          <div className="api-label">
            <span className="api-symbol">⌘</span>
            <div>
              <div className="api-title">API Authentication</div>
              <div className="api-description">
                Enter your AgentLens API key to load telemetry.
              </div>
            </div>
          </div>

          <input
            className="key"
            type="password"
            placeholder="Paste your API key (al_...)"
            value={key}
            onChange={(e) => changeKey(e.target.value.trim())}
          />
        </section>

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        {!key && (
          <div className="notice">
            Enter the API key printed by <code>python -m app.seed</code> to see
            your traces. It is stored only in this browser.
          </div>
        )}

        {key && loading && !summary && !error && (
          <div className="notice">Loading telemetry…</div>
        )}

        {activePage === 'dashboard' && (
          <>
            <section className="section-heading">
              <div>
                <h2>Performance Overview</h2>
                <p>Key metrics from your recent agent activity.</p>
              </div>

              <span className="refresh-label">Auto-refresh · 5 seconds</span>
            </section>

            {summary && (
              <div className="cards">
                <div className="card">
                  <div className="metric-top">
                    <span className="metric-label">Total Traces</span>
                    <span className="metric-icon purple">⌁</span>
                  </div>
                  <b>{summary.traces.toLocaleString()}</b>
                  <span className="metric-foot">Recorded executions</span>
                </div>

                <div className="card">
                  <div className="metric-top">
                    <span className="metric-label">Median Latency</span>
                    <span className="metric-icon blue">◷</span>
                  </div>
                  <b>{Math.round(summary.p50_ms).toLocaleString()} <small>ms</small></b>
                  <span className="metric-foot">P50 response time</span>
                </div>

                <div className="card">
                  <div className="metric-top">
                    <span className="metric-label">P95 Latency</span>
                    <span className="metric-icon orange">◴</span>
                  </div>
                  <b>{Math.round(summary.p95_ms).toLocaleString()} <small>ms</small></b>
                  <span className="metric-foot">95th percentile</span>
                </div>

                <div className="card">
                  <div className="metric-top">
                    <span className="metric-label">Error Rate</span>
                    <span className="metric-icon red">⚠</span>
                  </div>
                  <b>{(summary.trace_error_rate * 100).toFixed(1)}<small>%</small></b>
                  <span className="metric-foot">Traces with errors</span>
                </div>

                <div className="card">
                  <div className="metric-top">
                    <span className="metric-label">Total Tokens</span>
                    <span className="metric-icon green">✳</span>
                  </div>
                  <b>{(summary.input_tokens + summary.output_tokens).toLocaleString()}</b>
                  <span className="metric-foot">Input + output tokens</span>
                </div>

                <div className="card">
                  <div className="metric-top">
                    <span className="metric-label">Estimated Cost</span>
                    <span className="metric-icon yellow">$</span>
                  </div>
                  <b>${summary.cost_usd.toFixed(4)}</b>
                  <span className="metric-foot">Total estimated spend</span>
                </div>
              </div>
            )}
          </>
        )}

        {(activePage === 'traces' || activePage === 'dashboard') && (
          <section className="trace-section">
            <div className="section-heading trace-heading">
              <div>
                <h2>Trace Explorer</h2>
                <p>Inspect executions and their underlying spans.</p>
              </div>

              <div className="trace-controls">
                <input
                  className="trace-search"
                  placeholder="Search traces..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                <label className="error-filter">
                  <input
                    type="checkbox"
                    checked={onlyErrors}
                    onChange={(e) => setOnlyErrors(e.target.checked)}
                  />
                  Errors only
                </label>
              </div>
            </div>

            <div className="trace-layout">
              <div className="trace-table-panel">
                <div className="panel-title">
                  <span>Recent Traces</span>
                  <span className="trace-count">{filteredTraces.length}</span>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Trace</th>
                        <th>Latency</th>
                        <th>Spans</th>
                        <th>Tokens</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredTraces.map((t) => (
                        <tr
                          key={t.trace_id}
                          className={t.trace_id === selected ? 'sel' : ''}
                          onClick={() => {
                            if (t.trace_id !== selected) {
                              setSelected(t.trace_id)
                              setSelectedSpan(null)
                            }
                          }}
                        >
                          <td>
                            <div className="trace-name">
                              {t.root_name ?? 'Unknown'}
                            </div>
                            <div className="trace-time">
                              {new Date(t.start_time).toLocaleTimeString()}
                            </div>
                          </td>

                          <td>{Math.round(t.duration_ms ?? 0)} ms</td>
                          <td>{t.span_count}</td>
                          <td>{(t.input_tokens + t.output_tokens).toLocaleString()}</td>

                          <td>
                            <span className={'status-pill ' + (t.has_error ? 'failed' : 'success')}>
                              {t.has_error ? 'Error' : 'Success'}
                            </span>
                          </td>
                        </tr>
                      ))}

                      {filteredTraces.length === 0 && (
                        <tr>
                          <td colSpan={5} className="empty-table">
                            {!key
                              ? 'Enter an API key to load traces.'
                              : error && traces.length === 0
                                ? 'Traces could not be loaded.'
                                : traces.length === 0
                                ? onlyErrors
                                  ? 'No traces with errors.'
                                  : 'No traces yet. Run the demo agent or send OTLP spans to /v1/traces.'
                                : 'No traces match your search.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="trace-detail-panel">
                <div className="panel-title">
                  <span>Trace Details</span>
                  {selected && (
                    <span className="trace-id">{selected.slice(0, 12)}...</span>
                  )}
                </div>

                {selected ? (
                  <>
                    <div className="detail-summary">
                      <div className="detail-label">Selected Trace ID</div>
                      <div className="detail-value">{selected}</div>
                    </div>

                    <div className="waterfall-heading">
                      <span>Span Waterfall</span>
                      <span className="waterfall-legend">
                        <span className="legend-dot llm" /> LLM
                        <span className="legend-dot tool" /> Tool
                      </span>
                    </div>

                    <Waterfall
                      spans={spans}
                      loading={spansLoading}
                      selectedSpanId={selectedSpan?.span_id ?? null}
                      onSelect={setSelectedSpan}
                    />

                    {selectedSpan && (
                      <div className="span-detail">
                        <div className="panel-title">
                          <span>Span Details</span>
                          <button onClick={() => setSelectedSpan(null)}>
                            Close
                          </button>
                        </div>

                        <div className="detail-summary">
                          <div className="detail-label">Span Name</div>
                          <div className="detail-value">{selectedSpan.name}</div>
                        </div>

                        <div className="span-detail-grid">
                          <div>
                            <div className="detail-label">Status</div>
                            <div className="detail-value">{selectedSpan.status}</div>
                          </div>

                          <div>
                            <div className="detail-label">Duration</div>
                            <div className="detail-value">
                              {selectedSpan.duration_ms.toFixed(2)} ms
                            </div>
                          </div>

                          <div>
                            <div className="detail-label">Model</div>
                            <div className="detail-value">{selectedSpan.model ?? 'N/A'}</div>
                          </div>

                          <div>
                            <div className="detail-label">Input Tokens</div>
                            <div className="detail-value">
                              {selectedSpan.input_tokens.toLocaleString()}
                            </div>
                          </div>

                          <div>
                            <div className="detail-label">Output Tokens</div>
                            <div className="detail-value">
                              {selectedSpan.output_tokens.toLocaleString()}
                            </div>
                          </div>

                          <div>
                            <div className="detail-label">Estimated Cost</div>
                            <div className="detail-value">
                              ${selectedSpan.cost_usd.toFixed(6)}
                            </div>
                          </div>
                        </div>

                        <div className="detail-summary">
                          <div className="detail-label">Span ID</div>
                          <div className="detail-value">{selectedSpan.span_id}</div>
                        </div>

                        <div className="detail-summary">
                          <div className="detail-label">Parent Span ID</div>
                          <div className="detail-value">
                            {selectedSpan.parent_id ?? 'Root Span'}
                          </div>
                        </div>

                        <div className="detail-summary">
                          <div className="detail-label">Start Time</div>
                          <div className="detail-value">
                            {new Date(selectedSpan.start_time).toLocaleString()}
                          </div>
                        </div>

                        <div className="detail-summary">
                          <div className="detail-label">Attributes</div>
                          <pre className="span-attributes">
                            {JSON.stringify(selectedSpan.attributes, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="empty-detail">
                    <div className="empty-icon">⌁</div>
                    <div className="empty-title">No trace selected</div>
                    <p>Select a trace from the table to inspect its execution.</p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        <footer className="footer">
          <span>AgentLens · AI Agent Observability</span>
          <span>Telemetry refreshes automatically</span>
        </footer>
      </main>
    </div>
  )
}
