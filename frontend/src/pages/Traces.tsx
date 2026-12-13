import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePolling, type SpanRow, type TraceRow } from '../lib/api'
import { cleanInput, clock, ms, num, shortName, timeAgo, usd } from '../lib/format'
import { href, navigate } from '../lib/router'
import { buildTree, errorText } from '../lib/tree'
import { Icon } from '../components/Icon'
import { FlowGraph, SpanInspector, Story, Waterfall } from '../components/trace'
import { CopyButton, Empty, InfoTip, Skeleton } from '../components/ui'

type Props = {
  apiKey: string
  live: boolean
  traceId?: string
  spanId?: string
  initialQuery?: string
  initialErrors?: boolean
}

function useDebounced<T>(value: T, delay: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return v
}

function TraceCard({ t, selected, maxMs, link }: { t: TraceRow; selected: boolean; maxMs: number; link: string }) {
  const q = cleanInput(t.input_preview)
  return (
    <a
      className={'trace-card ' + (t.has_error ? 'err ' : '') + (selected ? 'sel' : '')}
      href={link}
      aria-current={selected ? 'true' : undefined}
      data-trace={t.trace_id}
    >
      <div className="row1">
        <span className="q">{q ?? shortName(t.root_name)}</span>
        <span className="t" title={new Date(t.start_time).toLocaleString()}>{timeAgo(t.start_time)}</span>
      </div>
      <div className="row2">
        <span style={{ minWidth: 54, color: t.has_error ? '#ffb1b1' : 'var(--text-2)' }}>{ms(t.duration_ms)}</span>
        <span className="lat"><i style={{ width: Math.max(3, ((t.duration_ms ?? 0) / maxMs) * 100) + '%' }} /></span>
        <span className="chips">
          <span className="chip" title="Model calls"><Icon name="llm" size={11} />{t.llm_calls}</span>
          <span className="chip" title="Tool calls"><Icon name="tool" size={11} />{t.tool_calls}</span>
        </span>
      </div>
    </a>
  )
}

function TraceDetail({ apiKey, live, traceId, spanId, row }: { apiKey: string; live: boolean; traceId: string; spanId?: string; row?: TraceRow }) {
  const res = usePolling<SpanRow[]>('/api/traces/' + traceId, apiKey, 8000, live)
  const [view, setView] = useState<'timeline' | 'graph' | 'story'>('timeline')
  const spans = useMemo(() => res.data ?? [], [res.data])
  const tree = useMemo(() => buildTree(spans), [spans])
  const selected = spans.find((s) => s.span_id === spanId) ?? null

  const select = (s: SpanRow) => navigate({ page: 'traces', traceId, spanId: s.span_id === spanId ? undefined : s.span_id })

  if (res.error && !res.data) {
    return <div className="panel"><Empty icon="alert" title="Could not load this trace"><p>{res.error}</p></Empty></div>
  }

  if (!res.data) {
    return (
      <div className="panel" style={{ display: 'grid', gap: 12 }}>
        <Skeleton h={22} w="60%" />
        <Skeleton h={70} />
        <Skeleton h={220} />
      </div>
    )
  }

  if (spans.length === 0) {
    return (
      <div className="panel">
        <Empty icon="search" title="Trace not found">
          <p>No spans with this trace id belong to your project. It may have been pruned, or it belongs to another project.</p>
        </Empty>
      </div>
    )
  }

  const root = tree[0]
  const failed = spans.filter((s) => s.status === 'error')
  const firstFailure = failed.find((s) => s.parent_id) ?? failed[0]
  const tokens = spans.reduce((a, s) => a + s.input_tokens + s.output_tokens, 0)
  const cost = spans.reduce((a, s) => a + s.cost_usd, 0)
  const question = cleanInput(row?.input_preview ?? (root.attributes['agent.input'] as string | undefined))
  const t0 = Math.min(...tree.map((s) => s.startMs))
  const duration = Math.max(...tree.map((s) => s.startMs + s.duration_ms)) - t0
  const why = firstFailure ? errorText(firstFailure) : null

  return (
    <div className="detail">
      <div className="panel detail-hero fade-in" key={traceId}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={'badge ' + (failed.length ? 'err' : 'ok')}>
              <Icon name={failed.length ? 'alert' : 'check'} size={13} /> {failed.length ? 'Failed' : 'Succeeded'}
            </span>
            <span className="badge agent">{shortName(root.name)}</span>
            <span style={{ color: 'var(--text-3)', fontSize: 12.5 }}>{clock(root.start_time)} · {timeAgo(root.start_time)}</span>
          </div>
          <CopyButton text={window.location.origin + window.location.pathname + href({ page: 'traces', traceId })} label="Copy link" />
        </div>
        <div className="question">{question ? <>“{question}”</> : shortName(root.name)}</div>
        {firstFailure && (
          <div className="alert" style={{ marginBottom: 14 }}>
            <Icon name="alert" />
            <div>
              <b>Failed at step “{shortName(firstFailure.name)}”</b>
              <div>{why ?? 'The step reported an error status.'}{' '}
                <button className="btn ghost small" style={{ padding: '2px 6px' }} onClick={() => select(firstFailure)}>Inspect step</button>
              </div>
            </div>
          </div>
        )}
        <div className="facts">
          <div className="fact"><span>Duration</span><b>{ms(duration)}</b></div>
          <div className="fact"><span>Steps</span><b>{spans.length}</b></div>
          <div className="fact"><span>Model calls</span><b>{spans.filter((s) => s.kind === 'chat').length}</b></div>
          <div className="fact"><span>Tool calls</span><b>{spans.filter((s) => s.kind === 'execute_tool').length}</b></div>
          <div className="fact"><span>Tokens</span><b>{num(tokens)}</b></div>
          <div className="fact"><span>Est. cost</span><b>{usd(cost)}</b></div>
        </div>
        <div className="idline" style={{ marginTop: 12 }}>
          trace id <code>{traceId}</code>
        </div>
      </div>

      <div className="panel fade-in" style={{ animationDelay: '60ms' }}>
        <div className="panel-head">
          <div>
            <div className="panel-title">
              {view === 'timeline' ? 'Timeline' : view === 'graph' ? 'Call graph' : 'What happened'}
              <InfoTip>
                {view === 'timeline'
                  ? <>Each row is a <b>span</b>: one step of the run. Bars show when it started and how long it took. Click a row for details.</>
                  : view === 'graph'
                    ? <>The agent on the left and each step it took, numbered in order. Red means the step failed.</>
                    : <>The same run told in plain words, step by step.</>}
              </InfoTip>
            </div>
            <div className="panel-sub">Click any step to inspect it</div>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="legend">
              <span><i className="swatch agent" /> Agent</span>
              <span><i className="swatch llm" /> LLM</span>
              <span><i className="swatch tool" /> Tool</span>
              <span><i className="swatch err" /> Failed</span>
            </div>
            <div className="segmented" role="tablist" aria-label="Trace view">
              <button className={view === 'timeline' ? 'on' : ''} onClick={() => setView('timeline')}>Timeline</button>
              <button className={view === 'graph' ? 'on' : ''} onClick={() => setView('graph')}>Graph</button>
              <button className={view === 'story' ? 'on' : ''} onClick={() => setView('story')}>Story</button>
            </div>
          </div>
        </div>
        {view === 'timeline' && <Waterfall tree={tree} selectedId={spanId ?? null} onSelect={select} />}
        {view === 'graph' && <FlowGraph tree={tree} selectedId={spanId ?? null} onSelect={select} />}
        {view === 'story' && <Story tree={tree} onSelect={select} />}
      </div>

      {selected ? (
        <SpanInspector span={selected} onClose={() => navigate({ page: 'traces', traceId })} />
      ) : (
        <div className="panel-sub" style={{ textAlign: 'center' }}>Tip: click a step above to see its inputs, outputs, tokens and raw attributes.</div>
      )}
    </div>
  )
}

export function Traces({ apiKey, live, traceId, spanId, initialQuery = '', initialErrors = false }: Props) {
  const [search, setSearch] = useState(initialQuery)
  const [onlyErrors, setOnlyErrors] = useState(initialErrors)
  const q = useDebounced(search.trim(), 250)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const list = usePolling<TraceRow[]>(
    `/api/traces?limit=100&only_errors=${onlyErrors}&q=${encodeURIComponent(q)}`,
    apiKey,
    5000,
    live,
  )
  const rows = useMemo(() => list.data ?? [], [list.data])
  // Links keep the current search and filter in the URL, so they survive a reload.
  const linkTo = useCallback(
    (id: string) => href({ page: 'traces', traceId: id, q: q || undefined, errors: onlyErrors || undefined }),
    [q, onlyErrors],
  )
  const maxMs = Math.max(1, ...rows.map((t) => t.duration_ms ?? 0))

  // Open the newest trace when nothing is selected, so the page is never blank.
  useEffect(() => {
    if (!traceId && rows.length > 0 && window.matchMedia('(min-width: 1181px)').matches) {
      window.location.replace(linkTo(rows[0].trace_id))
    }
  }, [traceId, rows, linkTo])

  // Keyboard: j/k (or arrows) move through traces, / focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (!['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key) || rows.length === 0) return
      e.preventDefault()
      const i = rows.findIndex((t) => t.trace_id === traceId)
      const next = e.key === 'j' || e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1)
      window.location.hash = linkTo(rows[next].trace_id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, traceId, linkTo])

  useEffect(() => {
    if (!traceId) return
    listRef.current?.querySelector(`[data-trace="${traceId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [traceId])

  return (
    <div className="traces-layout">
      <div className="panel trace-list-panel">
        <div className="toolbar">
          <label className="search">
            <Icon name="search" size={16} />
            <input
              ref={searchRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search question, tool or trace id"
              aria-label="Search traces"
            />
            {search ? (
              <button className="btn ghost small" style={{ padding: 2 }} onClick={() => setSearch('')} aria-label="Clear search"><Icon name="x" size={14} /></button>
            ) : <kbd>/</kbd>}
          </label>
          <div className="segmented" role="group" aria-label="Status filter">
            <button className={!onlyErrors ? 'on' : ''} onClick={() => setOnlyErrors(false)}>All</button>
            <button className={onlyErrors ? 'on' : ''} onClick={() => setOnlyErrors(true)}>Failed</button>
          </div>
        </div>
        <div className="list-meta">
          <span>{list.data ? `${rows.length}${rows.length === 100 ? '+' : ''} trace${rows.length === 1 ? '' : 's'}` : 'Loading…'}</span>
          <span><kbd>j</kbd> <kbd>k</kbd> to move</span>
        </div>
        <div className="trace-list" ref={listRef}>
          {!list.data && !list.error && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={68} r={14} />)}
          {list.error && !list.data && <p className="panel-sub">{list.error}</p>}
          {list.data && rows.length === 0 && (
            <Empty icon="search" title={q || onlyErrors ? 'Nothing matches' : 'No traces yet'}>
              <p>{q ? <>No trace mentions “{q}”.</> : onlyErrors ? 'No failed runs. Nice.' : <>Send some with <code>docker compose run --rm demo</code>.</>}</p>
            </Empty>
          )}
          {rows.map((t) => <TraceCard key={t.trace_id} t={t} selected={t.trace_id === traceId} maxMs={maxMs} link={linkTo(t.trace_id)} />)}
        </div>
      </div>

      {traceId ? (
        <TraceDetail apiKey={apiKey} live={live} traceId={traceId} spanId={spanId} row={rows.find((t) => t.trace_id === traceId)} />
      ) : (
        <div className="panel">
          <Empty icon="traces" title="Pick a trace">
            <p>Choose a run on the left to see every step the agent took, how long each took, and where it went wrong.</p>
          </Empty>
        </div>
      )}
    </div>
  )
}
