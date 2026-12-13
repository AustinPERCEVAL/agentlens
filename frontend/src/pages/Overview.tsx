import { usePolling, type Breakdown, type Summary, type TimeRange, type Timeseries, type TraceRow } from '../lib/api'
import { cleanInput, kindOf, ms, num, pct, shortName, timeAgo, usd, KIND_LABEL } from '../lib/format'
import { href } from '../lib/router'
import { HealthRing, Histogram, LatencyChart, Sparkline, TrafficChart } from '../components/charts'
import { Icon, type IconName } from '../components/Icon'
import { CountUp, Empty, InfoTip, Skeleton, CommandLine } from '../components/ui'

const RANGES: { id: TimeRange; label: string }[] = [
  { id: 'auto', label: 'All recent' },
  { id: '15m', label: '15m' },
  { id: '1h', label: '1h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
]

type Props = {
  apiKey: string
  live: boolean
  range: TimeRange
  onRange: (r: TimeRange) => void
}

function Kpi({
  icon, tint, label, tip, value, foot, spark, sparkColor, delay,
}: {
  icon: IconName; tint: string; label: string; tip: React.ReactNode; value: React.ReactNode; foot: string; spark?: number[]; sparkColor: string; delay: number
}) {
  return (
    <div className="panel kpi fade-in" style={{ animationDelay: delay + 'ms' }}>
      <div className="kpi-top">
        <span className="kpi-label">{label} <InfoTip>{tip}</InfoTip></span>
        <span className="kpi-icon" style={{ background: `color-mix(in srgb, ${tint} 16%, transparent)`, color: tint }}>
          <Icon name={icon} size={16} />
        </span>
      </div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot">{foot}</div>
      {spark && <Sparkline values={spark} color={sparkColor} />}
    </div>
  )
}

export function Overview({ apiKey, live, range, onRange }: Props) {
  const summary = usePolling<Summary>('/api/metrics/summary', apiKey, 5000, live)
  const series = usePolling<Timeseries>(`/api/metrics/timeseries?range=${range}&buckets=36`, apiKey, 5000, live)
  const breakdown = usePolling<Breakdown>('/api/metrics/breakdown', apiKey, 10000, live)
  const failures = usePolling<TraceRow[]>('/api/traces?only_errors=true&limit=6', apiKey, 5000, live)

  const s = summary.data
  const pts = series.data?.points ?? []
  // Sparklines skip empty time slices so quiet gaps don't flatten the shape.
  const active = pts.filter((p) => p.traces > 0)
  const empty = s !== null && s.traces === 0

  if (empty) {
    return (
      <div className="panel fade-in">
        <Empty icon="spark" title="No traces yet">
          <p>Your key works. Now send some agent runs. The quickest way is the demo, which needs no Python and no model API key:</p>
          <div style={{ width: 'min(520px, 100%)', marginTop: 8 }}><CommandLine cmd={`docker compose run --rm -e AGENTLENS_API_KEY=${apiKey.slice(0, 6)}… demo`} /></div>
          <p style={{ fontSize: 12.5, color: 'var(--text-3)' }}>Replace the shortened key with your full key, or run <code>docker compose run --rm demo</code> to get a fresh one. This page updates by itself.</p>
        </Empty>
      </div>
    )
  }

  const ops = breakdown.data?.operations.filter((o) => o.kind !== 'invoke_agent') ?? []
  const maxCalls = Math.max(1, ...ops.map((o) => o.calls))
  const successRate = s ? (s.traces ? 1 - s.trace_error_rate : null) : null

  return (
    <>
      <div className="hero-grid">
        <div className="panel health fade-in">
          <div className="eyebrow" style={{ alignSelf: 'flex-start' }}>
            Agent health <InfoTip>The share of traces (agent runs) that finished without any failed step. 95% or more is shown as healthy.</InfoTip>
          </div>
          {s ? <HealthRing rate={successRate} /> : <Skeleton h={200} w={200} r={100} />}
          <div className="health-caption">
            {s && s.traces > 0
              ? <>{num(s.traces - Math.round(s.trace_error_rate * s.traces))} of {num(s.traces)} runs succeeded.</>
              : 'Waiting for data…'}
          </div>
          <div className="health-facts">
            <div><b>{s ? num(s.traces) : '–'}</b><span>runs</span></div>
            <div><b>{s ? ms(s.p50_ms) : '–'}</b><span>typical</span></div>
            <div><b>{s ? usd(s.cost_usd) : '–'}</b><span>est. cost</span></div>
          </div>
        </div>

        <div className="panel fade-in" style={{ animationDelay: '80ms' }}>
          <div className="panel-head">
            <div>
              <div className="panel-title">Traffic <InfoTip>How many agent runs started in each time slice. Red is runs where at least one step failed. Hover a bar for details.</InfoTip></div>
              <div className="panel-sub">Agent runs over time, successful vs failed</div>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="legend"><span><i className="swatch llm" /> Successful</span><span><i className="swatch err" /> Failed</span></div>
              <div className="segmented" role="group" aria-label="Time range">
                {RANGES.map((r) => (
                  <button key={r.id} className={range === r.id ? 'on' : ''} onClick={() => onRange(r.id)}>{r.label}</button>
                ))}
              </div>
            </div>
          </div>
          {series.data ? <TrafficChart points={pts} bucketSeconds={series.data.bucket_seconds} height={250} /> : <Skeleton h={250} />}
        </div>
      </div>

      <div className="kpis">
        <Kpi delay={0} icon="layers" tint="var(--agent)" sparkColor="#9887ef" label="Traces"
          tip={<><b>A trace</b> is one full agent run: the request, every model call and tool call it made, and the answer.</>}
          value={s ? <CountUp value={s.traces} format={num} /> : <Skeleton h={30} w={80} />}
          foot="agent runs recorded" spark={active.map((p) => p.traces)} />
        <Kpi delay={60} icon="clock" tint="var(--tool)" sparkColor="#00b894" label="P50 latency"
          tip={<><b>P50</b>: half of all runs finished faster than this. It is the "typical" run time.</>}
          value={s ? <CountUp value={s.p50_ms} format={(v) => ms(v)} /> : <Skeleton h={30} w={80} />}
          foot="P50, typical run" spark={active.map((p) => p.p50_ms ?? 0)} />
        <Kpi delay={120} icon="bolt" tint="var(--warn)" sparkColor="#e0a030" label="P95 latency"
          tip={<><b>P95</b>: 95% of runs finished faster than this. It shows how slow your slowest users' experience is.</>}
          value={s ? <CountUp value={s.p95_ms} format={(v) => ms(v)} /> : <Skeleton h={30} w={80} />}
          foot="slowest 5% start here" spark={active.map((p) => p.p95_ms ?? 0)} />
        <Kpi delay={180} icon="alert" tint="var(--bad)" sparkColor="#eb6263" label="Error rate"
          tip={<>Share of runs where at least one step (a model call, a tool, or the agent itself) reported an error.</>}
          value={s ? <CountUp value={s.trace_error_rate} format={(v) => pct(v)} /> : <Skeleton h={30} w={80} />}
          foot="runs with a failed step" spark={active.map((p) => p.errors)} />
        <Kpi delay={240} icon="tokens" tint="var(--llm)" sparkColor="#338ced" label="Tokens"
          tip={<><b>Tokens</b> are the chunks of text models read and write. You pay per token, so this drives cost.</>}
          value={s ? <CountUp value={s.input_tokens + s.output_tokens} format={num} /> : <Skeleton h={30} w={80} />}
          foot={s ? `${num(s.input_tokens)} in · ${num(s.output_tokens)} out` : 'input + output'} spark={active.map((p) => p.tokens)} />
        <Kpi delay={300} icon="coins" tint="#c9a7ff" sparkColor="#b1a4f6" label="Est. cost"
          tip={<>Estimated from token counts and the per-model prices in <code>backend/app/cost.py</code>. Not a provider invoice.</>}
          value={s ? <CountUp value={s.cost_usd} format={usd} /> : <Skeleton h={30} w={80} />}
          foot="estimated model spend" spark={active.map((p) => p.cost_usd)} />
      </div>

      <div className="grid-2">
        <div className="panel fade-in">
          <div className="panel-head">
            <div>
              <div className="panel-title">Latency over time <InfoTip>The typical (P50) and slow-end (P95) run time in each time slice. A rising P95 line means some users are waiting longer.</InfoTip></div>
              <div className="panel-sub">How long agent runs take</div>
            </div>
            <div className="legend"><span><i className="swatch" style={{ background: 'var(--agent)' }} /> P95</span><span><i className="swatch" style={{ background: 'var(--tool)' }} /> P50</span></div>
          </div>
          {series.data ? <LatencyChart points={pts} bucketSeconds={series.data.bucket_seconds} /> : <Skeleton h={220} />}
        </div>
        <div className="panel fade-in">
          <div className="panel-head">
            <div>
              <div className="panel-title">Latency spread <InfoTip>Each bar counts runs that took that long. Purple bars are slower than P95.</InfoTip></div>
              <div className="panel-sub">How many runs took how long</div>
            </div>
            <div className="legend"><span><i className="swatch llm" /> Up to P95</span><span><i className="swatch agent" /> Slowest 5%</span></div>
          </div>
          {breakdown.data && s ? <Histogram bins={breakdown.data.latency_histogram} p50={s.p50_ms} p95={s.p95_ms} height={220} /> : <Skeleton h={220} />}
        </div>
      </div>

      <div className="grid-3">
        <div className="panel fade-in">
          <div className="panel-head">
            <div>
              <div className="panel-title">What your agent does <InfoTip>Every model and tool call, counted across all runs. The red part of a bar is calls that failed.</InfoTip></div>
              <div className="panel-sub">Model and tool calls, most used first</div>
            </div>
            <div className="legend"><span><i className="swatch llm" /> LLM</span><span><i className="swatch tool" /> Tool</span><span><i className="swatch err" /> Failed</span></div>
          </div>
          {!breakdown.data ? <Skeleton h={180} /> : ops.length === 0 ? <p className="panel-sub">No model or tool calls yet.</p> : (
            <div className="ops-list">
              {ops.slice(0, 8).map((o) => {
                const k = kindOf(o.kind)
                return (
                  <a className="op-row" key={o.kind + o.name} href={href({ page: 'traces', q: o.name })} title={`Find traces that used ${o.name}`}>
                    <span className={'story-ico ' + k} style={{ width: 22, height: 22, borderRadius: 7 }}><Icon name={k === 'llm' ? 'llm' : k === 'tool' ? 'tool' : 'layers'} size={12} /></span>
                    <span className="op-name">{o.name}<small>{KIND_LABEL[k]} · avg {ms(o.avg_ms)}{o.errors ? ` · ${o.errors} failed` : ''}</small></span>
                    <span className="op-bar" aria-hidden="true">
                      <i style={{ width: ((o.calls - o.errors) / maxCalls) * 100 + '%', background: `var(--${k})` }} />
                      {o.errors > 0 && <i style={{ width: (o.errors / maxCalls) * 100 + '%', background: 'var(--bad)' }} />}
                    </span>
                    <span className="op-num">{num(o.calls)} calls</span>
                  </a>
                )
              })}
            </div>
          )}
        </div>
        <div className="panel fade-in">
          <div className="panel-head">
            <div>
              <div className="panel-title">Recent failures</div>
              <div className="panel-sub">Click one to see exactly which step broke</div>
            </div>
            <a className="btn small" href={href({ page: 'traces', errors: true })}>All failures <Icon name="arrow" size={14} /></a>
          </div>
          {!failures.data ? <Skeleton h={180} /> : failures.data.length === 0 ? (
            <Empty icon="check" title="No failures">
              <p>Every recorded run finished cleanly.</p>
            </Empty>
          ) : (
            <div className="feed">
              {failures.data.map((t) => (
                <a key={t.trace_id} className="feed-item" href={href({ page: 'traces', traceId: t.trace_id })}>
                  <span className="story-ico err"><Icon name="alert" size={14} /></span>
                  <span className="q">{cleanInput(t.input_preview) ?? shortName(t.root_name)}</span>
                  <span className="when">{timeAgo(t.start_time)}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
