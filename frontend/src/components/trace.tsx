import { useMemo, useState } from 'react'
import type { SpanRow } from '../lib/api'
import { KIND_LABEL, cleanInput, kindOf, ms, num, shortName, usd, type Kind } from '../lib/format'
import { errorText, type TreeSpan } from '../lib/tree'
import { Icon } from './Icon'
import { CopyButton } from './ui'

const KIND_ICON: Record<Kind, 'agent' | 'llm' | 'tool' | 'layers'> = {
  agent: 'agent',
  llm: 'llm',
  tool: 'tool',
  other: 'layers',
}

/* ---------------------------------------------------------------- Story */
/** Plain-language narration of what the agent did, step by step. */
export function Story({ tree, onSelect }: { tree: TreeSpan[]; onSelect: (s: SpanRow) => void }) {
  return (
    <div className="story">
      {tree.map((s) => {
        const k = kindOf(s.kind)
        const err = s.status === 'error'
        const why = errorText(s)
        let text
        if (k === 'agent') {
          text = <>Agent <b>{shortName(s.name)}</b> {err ? 'started, but the run failed' : 'handled the request'}</>
        } else if (k === 'llm') {
          text = err
            ? <>Call to model <b>{s.model ?? shortName(s.name)}</b> failed</>
            : <>Asked <b>{s.model ?? shortName(s.name)}</b>: {num(s.input_tokens)} tokens in, {num(s.output_tokens)} out</>
        } else if (k === 'tool') {
          const args = cleanInput(s.attributes['tool.arguments'] as string | undefined)
          text = <>Called tool <b>{shortName(s.name)}</b>{args ? <> with <code>{args.length > 60 ? args.slice(0, 60) + '…' : args}</code></> : null}{err ? ' and it failed' : ''}</>
        } else {
          text = <><b>{s.name}</b></>
        }
        return (
          <button key={s.span_id} type="button" className="story-step" onClick={() => onSelect(s)} style={{ background: 'none', border: 0, textAlign: 'left', paddingLeft: s.depth > 0 ? 0 : 0 }}>
            <span className={'story-ico ' + (err ? 'err' : k)}><Icon name={err ? 'alert' : KIND_ICON[k]} size={15} /></span>
            <span className="story-text">
              {text}
              {why && <span style={{ display: 'block', color: '#ffb1b1', fontSize: 12.5, marginTop: 2 }}>{why}</span>}
            </span>
            <span className="story-ms">{ms(s.duration_ms)}</span>
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------- Waterfall */
export function Waterfall({
  tree,
  selectedId,
  onSelect,
}: {
  tree: TreeSpan[]
  selectedId: string | null
  onSelect: (s: SpanRow) => void
}) {
  const [hover, setHover] = useState<string | null>(null)
  const t0 = Math.min(...tree.map((s) => s.startMs))
  const t1 = Math.max(...tree.map((s) => s.startMs + s.duration_ms))
  const total = Math.max(t1 - t0, 0.001)
  const ticks = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div className="wf" role="list" aria-label="Span timeline">
      <div className="wf-ruler">
        <span>Step</span>
        <div className="wf-ticks">
          {ticks.map((f) => (
            <span key={f} style={{ left: f * 100 + '%' }}>{ms(total * f)}</span>
          ))}
        </div>
        <span style={{ textAlign: 'right' }}>Duration</span>
      </div>
      {tree.map((s, i) => {
        const k = kindOf(s.kind)
        const err = s.status === 'error'
        const guide = s.ancestorsLast.slice(1).map((last) => (last ? '   ' : '│  ')).join('') + (s.depth > 0 ? (s.isLast ? '└─ ' : '├─ ') : '')
        return (
          <button
            type="button"
            role="listitem"
            key={s.span_id}
            className={'wf-row ' + (selectedId === s.span_id ? 'sel' : '')}
            onClick={() => onSelect(s)}
            onMouseEnter={() => setHover(s.span_id)}
            onMouseLeave={() => setHover(null)}
            aria-label={`${s.name}, ${ms(s.duration_ms)}${err ? ', failed' : ''}`}
          >
            <span className="wf-name">
              {guide && <span className="wf-guide" style={{ whiteSpace: 'pre' }}>{guide}</span>}
              <span className={'swatch ' + (err ? 'err' : k)} />
              <span className="n" title={s.name}>{shortName(s.name)}</span>
            </span>
            <span className="wf-track">
              <span
                className={'wf-bar ' + (err ? 'err' : k)}
                style={{
                  left: ((s.startMs - t0) / total) * 100 + '%',
                  width: Math.max((s.duration_ms / total) * 100, 0.6) + '%',
                  animationDelay: i * 40 + 'ms',
                }}
              />
              {hover === s.span_id && (
                <span className="chart-tooltip" style={{ left: ((s.startMs - t0 + s.duration_ms / 2) / total) * 100 + '%', top: 0 }}>
                  <span className="t-title" style={{ display: 'block' }}>{KIND_LABEL[k]} · {shortName(s.name)}</span>
                  <span className="t-row" style={{ display: 'flex' }}><span>Starts at</span><b>+{ms(s.startMs - t0)}</b></span>
                  <span className="t-row" style={{ display: 'flex' }}><span>Duration</span><b>{ms(s.duration_ms)}</b></span>
                  {s.input_tokens + s.output_tokens > 0 && (
                    <span className="t-row" style={{ display: 'flex' }}><span>Tokens</span><b>{num(s.input_tokens + s.output_tokens)}</b></span>
                  )}
                  {err && <span className="t-row" style={{ display: 'flex', color: '#ffb1b1' }}><span>Status</span><b>failed</b></span>}
                </span>
              )}
            </span>
            <span className="wf-ms">{ms(s.duration_ms)}</span>
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------ Flow graph */
/**
 * The trace as a node graph: agent on the left, each step it took fanning
 * out to the right in time order. Nested steps go one column further.
 */
export function FlowGraph({
  tree,
  selectedId,
  onSelect,
}: {
  tree: TreeSpan[]
  selectedId: string | null
  onSelect: (s: SpanRow) => void
}) {
  const layout = useMemo(() => {
    const nodeW = 196
    const nodeH = 50
    const colGap = 70
    const rowGap = 14
    const kids = new Map<string, string[]>()
    for (const s of tree) {
      if (s.parent_id) kids.set(s.parent_id, [...(kids.get(s.parent_id) ?? []), s.span_id])
    }

    // Leaves take one row each, in time order; a parent sits centred on its children.
    const at = new Map<string, { x: number; y: number }>()
    let row = 0
    for (const s of tree) {
      at.set(s.span_id, { x: 20 + s.depth * (nodeW + colGap), y: 20 + row * (nodeH + rowGap) })
      if (!kids.has(s.span_id)) row += 1
    }
    for (let i = tree.length - 1; i >= 0; i--) {
      const ch = kids.get(tree[i].span_id)
      if (!ch) continue
      const ys = ch.map((id) => at.get(id)!.y)
      at.get(tree[i].span_id)!.y = (Math.min(...ys) + Math.max(...ys)) / 2
    }

    const pos = tree.map((s) => at.get(s.span_id)!)
    const maxDepth = Math.max(0, ...tree.map((s) => s.depth))
    const height = Math.max(0, ...pos.map((p) => p.y)) + nodeH + 20
    const width = 40 + (maxDepth + 1) * nodeW + maxDepth * colGap
    return { pos, nodeW, nodeH, width, height, get: (id: string) => at.get(id) }
  }, [tree])

  const color = (s: SpanRow) => (s.status === 'error' ? 'var(--bad)' : `var(--${kindOf(s.kind)})`)
  const order = new Map(tree.filter((s) => s.depth > 0).map((s, i) => [s.span_id, i + 1]))

  return (
    <div className="flow">
      <svg width="100%" viewBox={`0 0 ${Math.max(layout.width, 560)} ${layout.height}`} style={{ maxHeight: 520 }}>
        <defs>
          <linearGradient id="edgeGrad" x1="0" x2="1">
            <stop offset="0" stopColor="#9887ef" />
            <stop offset="1" stopColor="#00b894" />
          </linearGradient>
        </defs>
        {tree.map((s, i) => {
          const parent = s.parent_id ? layout.get(s.parent_id) : undefined
          if (!parent) return null
          const p = layout.pos[i]
          const x1 = parent.x + layout.nodeW
          const y1 = parent.y + layout.nodeH / 2
          const x2 = p.x
          const y2 = p.y + layout.nodeH / 2
          const mx = (x1 + x2) / 2
          return (
            <path
              key={'e' + s.span_id}
              className={'edge ' + (s.status === 'error' ? '' : 'live')}
              d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`}
              style={s.status === 'error' ? { stroke: 'var(--bad)', strokeDasharray: '3 4' } : undefined}
            />
          )
        })}
        {tree.map((s, i) => {
          const p = layout.pos[i]
          const k = kindOf(s.kind)
          const n = order.get(s.span_id)
          return (
            <g
              key={s.span_id}
              className={'node ' + (selectedId === s.span_id ? 'sel' : '')}
              transform={`translate(${p.x},${p.y})`}
              onClick={() => onSelect(s)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(s)}
              aria-label={`${KIND_LABEL[k]} ${shortName(s.name)}`}
            >
              <rect width={layout.nodeW} height={layout.nodeH} rx={14} fill="rgba(20,18,44,0.95)" stroke={color(s)} strokeOpacity={0.7} strokeWidth={1.5} />
              <rect x={0} y={0} width={5} height={layout.nodeH} rx={2.5} fill={color(s)} />
              <text x={16} y={21}>{shortName(s.name).slice(0, 24)}</text>
              <text x={16} y={38} className="sub">
                {n ? `#${n} · ` : ''}{KIND_LABEL[k]} · {ms(s.duration_ms)}
              </text>
              {s.status === 'error' && <circle cx={layout.nodeW - 14} cy={14} r={5} fill="var(--bad)" />}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/* -------------------------------------------------------------- JSON view */
function JsonView({ value }: { value: unknown }) {
  const html = JSON.stringify(value, null, 2)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi, (m, str, colon, bool) => {
      if (str) return colon ? `<span class="k">${str}</span>${colon}` : `<span class="s">${str}</span>`
      if (bool) return `<span class="b">${m}</span>`
      return `<span class="n">${m}</span>`
    })
  return <pre className="json" dangerouslySetInnerHTML={{ __html: html }} />
}

/* -------------------------------------------------------------- Inspector */
export function SpanInspector({ span, onClose }: { span: SpanRow; onClose: () => void }) {
  const [tab, setTab] = useState<'overview' | 'attributes' | 'json'>('overview')
  const k = kindOf(span.kind)
  const err = span.status === 'error'
  const why = errorText(span)
  const attrs = Object.entries(span.attributes)

  const captured: [string, string][] = (
    [
      ['Input', span.attributes['agent.input']],
      ['Arguments', span.attributes['tool.arguments']],
      ['Result', span.attributes['tool.result']],
    ] as [string, unknown][]
  )
    .filter(([, v]) => typeof v === 'string' && v)
    .map(([l, v]) => [l, cleanInput(v as string) ?? ''])

  return (
    <div className="panel inspector fade-in" key={span.span_id}>
      <div className="inspector-head">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={'badge ' + k}>{KIND_LABEL[k]}</span>
            <span className={'badge ' + (err ? 'err' : 'ok')}>{err ? 'Failed' : 'OK'}</span>
          </div>
          <h3 style={{ fontSize: 18, marginTop: 8, overflowWrap: 'anywhere' }}>{span.name}</h3>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div className="tabs" role="tablist">
            {(['overview', 'attributes', 'json'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'json' ? 'Raw JSON' : t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
          <button className="btn ghost small" onClick={onClose} aria-label="Close span details"><Icon name="x" size={16} /></button>
        </div>
      </div>
      <div className="inspector-body">
        {tab === 'overview' && (
          <>
            {why && (
              <div className="alert" style={{ marginBottom: 14 }}>
                <Icon name="alert" />
                <div><b>Why it failed</b><div>{why}</div></div>
              </div>
            )}
            <div className="facts" style={{ marginBottom: 14 }}>
              <div className="fact"><span>Duration</span><b>{ms(span.duration_ms)}</b></div>
              <div className="fact"><span>Model</span><b style={{ fontSize: 14 }}>{span.model ?? '–'}</b></div>
              <div className="fact"><span>Tokens in</span><b>{num(span.input_tokens)}</b></div>
              <div className="fact"><span>Tokens out</span><b>{num(span.output_tokens)}</b></div>
              <div className="fact"><span>Est. cost</span><b>{usd(span.cost_usd)}</b></div>
            </div>
            {captured.map(([label, value]) => (
              <div key={label} style={{ marginBottom: 12 }}>
                <div className="eyebrow" style={{ marginBottom: 6 }}>{label}</div>
                <div className="quote" style={{ fontSize: 13, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value}</div>
              </div>
            ))}
            {captured.length === 0 && k !== 'llm' && (
              <p className="panel-sub" style={{ marginTop: 0 }}>
                Inputs and outputs are not recorded by default. Set <code>AGENTLENS_CAPTURE_CONTENT=1</code> in your agent to capture them (values are still redacted).
              </p>
            )}
            <div className="kv">
              <div>span_id</div><div className="mono">{span.span_id}</div>
              <div>parent_id</div><div className="mono">{span.parent_id ?? 'none (root span)'}</div>
              <div>started</div><div>{new Date(span.start_time).toLocaleString()}</div>
            </div>
          </>
        )}
        {tab === 'attributes' && (
          attrs.length ? (
            <div className="kv">
              {attrs.map(([key, v]) => (
                <div key={key} style={{ display: 'contents' }}>
                  <div>{key}</div>
                  <div>{typeof v === 'string' ? v : JSON.stringify(v)}</div>
                </div>
              ))}
            </div>
          ) : <p className="panel-sub">This span has no attributes.</p>
        )}
        {tab === 'json' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
              <CopyButton text={JSON.stringify(span, null, 2)} label="Copy JSON" />
            </div>
            <JsonView value={span} />
          </>
        )}
      </div>
    </div>
  )
}
