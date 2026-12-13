import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { TimePoint } from '../lib/api'
import { ms, num, pct, usd } from '../lib/format'

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setW(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return [ref, w]
}

function niceMax(v: number): number {
  if (v <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(v)))
  const f = v / exp
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nice * exp
}

function timeLabel(iso: string, spanSeconds: number): string {
  const d = new Date(iso)
  if (spanSeconds > 2 * 86400) return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  if (spanSeconds < 600) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function Tooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div className="chart-tooltip" style={{ left: x, top: y }}>
      {children}
    </div>
  )
}

/* ---------------------------------------------------------------- Sparkline */
export function Sparkline({ values, color, height = 40 }: { values: number[]; color: string; height?: number }) {
  const id = useId().replace(/:/g, '')
  const [ref, w] = useWidth<HTMLDivElement>()
  const max = Math.max(...values, 0) || 1
  const n = values.length

  const pts = values.map((v, i) => [n > 1 ? (i / (n - 1)) * w : w / 2, height - 3 - (v / max) * (height - 8)] as const)
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('')
  const area = line + `L${w},${height}L0,${height}Z`

  return (
    <div ref={ref} className="kpi-spark">
      {w > 0 && n > 1 && (
        <svg width={w} height={height} aria-hidden="true">
          <defs>
            <linearGradient id={'sp' + id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.35" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#sp${id})`} />
          <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        </svg>
      )}
    </div>
  )
}

/* ------------------------------------------------------------ Health ring */
export function HealthRing({ rate, size = 200 }: { rate: number | null; size?: number }) {
  const id = useId().replace(/:/g, '')
  const r = size / 2 - 16
  const c = 2 * Math.PI * r
  const value = rate ?? 0
  const color = rate === null ? 'var(--text-3)' : value >= 0.95 ? 'var(--good)' : value >= 0.8 ? 'var(--warn)' : 'var(--bad)'

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={rate === null ? 'No data yet' : `Success rate ${pct(value)}`}>
      <defs>
        <linearGradient id={'hr' + id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9887ef" />
          <stop offset=".5" stopColor="#338ced" />
          <stop offset="1" stopColor="#00b894" />
        </linearGradient>
        <filter id={'glow' + id}>
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      {/* tick marks */}
      {Array.from({ length: 60 }, (_, i) => {
        const a = (i / 60) * Math.PI * 2 - Math.PI / 2
        const r1 = r + 10
        const r2 = r + (i % 5 === 0 ? 15 : 12)
        return (
          <line
            key={i}
            x1={size / 2 + Math.cos(a) * r1}
            y1={size / 2 + Math.sin(a) * r1}
            x2={size / 2 + Math.cos(a) * r2}
            y2={size / 2 + Math.sin(a) * r2}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={1}
          />
        )
      })}
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={12} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#hr${id})`} strokeWidth={12} strokeLinecap="round"
        strokeDasharray={`${c * value} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        filter={`url(#glow${id})`} opacity={0.6}
        style={{ transition: 'stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)' }}
      />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#hr${id})`} strokeWidth={12} strokeLinecap="round"
        strokeDasharray={`${c * value} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)' }}
      />
      <text x="50%" y="47%" textAnchor="middle" fill="var(--text)" style={{ font: '700 38px var(--font-display)', letterSpacing: '-0.03em' }}>
        {rate === null ? '–' : (value * 100).toFixed(1) + '%'}
      </text>
      <text x="50%" y="60%" textAnchor="middle" fill={color} style={{ font: '600 12px var(--font)', letterSpacing: '0.12em' }}>
        {rate === null ? 'NO DATA YET' : value >= 0.95 ? 'HEALTHY' : value >= 0.8 ? 'DEGRADED' : 'UNHEALTHY'}
      </text>
    </svg>
  )
}

/* ----------------------------------------------------------- Traffic chart */
export function TrafficChart({ points, bucketSeconds, height = 220 }: { points: TimePoint[]; bucketSeconds: number; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { l: 34, r: 8, t: 10, b: 24 }
  const iw = Math.max(0, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const max = niceMax(Math.max(...points.map((p) => p.traces), 1))
  const n = points.length || 1
  const slot = iw / n
  const bw = Math.max(2, slot - 3)
  const y = (v: number) => pad.t + ih - (v / max) * ih
  const span = bucketSeconds * n
  const labelEvery = Math.ceil(n / Math.max(1, Math.floor(iw / 90)))

  return (
    <div className="chart-wrap" ref={ref} onMouseLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label="Traces per time bucket, split into successful and failed">
          <g className="axis">
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line className="gridline" x1={pad.l} x2={w - pad.r} y1={y(max * f)} y2={y(max * f)} />
                <text x={pad.l - 8} y={y(max * f) + 3} textAnchor="end">{num(max * f)}</text>
              </g>
            ))}
            {points.map((p, i) =>
              i % labelEvery === 0 ? (
                <text key={i} x={pad.l + slot * i + slot / 2} y={height - 6} textAnchor="middle">{timeLabel(p.start, span)}</text>
              ) : null,
            )}
          </g>
          {points.map((p, i) => {
            const ok = p.traces - p.errors
            const x = pad.l + slot * i + (slot - bw) / 2
            const okTop = y(ok)
            const errTop = y(p.traces)
            const dim = hover !== null && hover !== i
            return (
              <g key={i} opacity={dim ? 0.45 : 1} style={{ transition: 'opacity 0.15s' }}>
                {ok > 0 && <rect x={x} y={okTop} width={bw} height={y(0) - okTop} rx={Math.min(4, bw / 2)} fill="var(--llm)" />}
                {p.errors > 0 && (
                  <rect x={x} y={errTop} width={bw} height={Math.max(2, okTop - errTop - (ok > 0 ? 2 : 0))} rx={Math.min(4, bw / 2)} fill="var(--bad)" />
                )}
                <rect
                  x={pad.l + slot * i} y={pad.t} width={slot} height={ih} fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              </g>
            )
          })}
        </svg>
      )}
      {hover !== null && points[hover] && (
        <Tooltip x={pad.l + slot * hover + slot / 2} y={y(points[hover].traces)}>
          <div className="t-title">{timeLabel(points[hover].start, span)}</div>
          <div className="t-row"><span><i className="swatch llm" /> Successful</span><b>{points[hover].traces - points[hover].errors}</b></div>
          <div className="t-row"><span><i className="swatch err" /> Failed</span><b>{points[hover].errors}</b></div>
          <div className="t-row"><span>Tokens</span><b>{num(points[hover].tokens)}</b></div>
          <div className="t-row"><span>Est. cost</span><b>{usd(points[hover].cost_usd)}</b></div>
        </Tooltip>
      )}
    </div>
  )
}

/* ----------------------------------------------------------- Latency chart */
export function LatencyChart({ points, bucketSeconds, height = 220 }: { points: TimePoint[]; bucketSeconds: number; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { l: 46, r: 40, t: 12, b: 24 }
  const iw = Math.max(0, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const max = niceMax(Math.max(...points.map((p) => p.p95_ms ?? 0), 1))
  const n = points.length
  const x = (i: number) => pad.l + (n > 1 ? (i / (n - 1)) * iw : iw / 2)
  const y = (v: number) => pad.t + ih - (v / max) * ih
  const span = bucketSeconds * n
  const labelEvery = Math.ceil(n / Math.max(1, Math.floor(iw / 90)))

  const path = (key: 'p50_ms' | 'p95_ms') => {
    let d = ''
    let pen = false
    points.forEach((p, i) => {
      const v = p[key]
      if (v === null) {
        pen = false
        return
      }
      d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)
      pen = true
    })
    return d
  }

  const last = (key: 'p50_ms' | 'p95_ms') => {
    for (let i = n - 1; i >= 0; i--) if (points[i][key] !== null) return { i, v: points[i][key] as number }
    return null
  }

  const l50 = last('p50_ms')
  const l95 = last('p95_ms')
  const labelsClash = l50 && l95 && Math.abs(y(l50.v) - y(l95.v)) < 14

  const onMove = (e: React.MouseEvent) => {
    const rect = (e.currentTarget as SVGElement).getBoundingClientRect()
    const px = e.clientX - rect.left
    const i = Math.round(((px - pad.l) / Math.max(iw, 1)) * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, i)))
  }

  return (
    <div className="chart-wrap" ref={ref} onMouseLeave={() => setHover(null)}>
      {w > 0 && n > 0 && (
        <svg width={w} height={height} onMouseMove={onMove} role="img" aria-label="Median and P95 latency over time">
          <g className="axis">
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line className="gridline" x1={pad.l} x2={w - pad.r} y1={y(max * f)} y2={y(max * f)} />
                <text x={pad.l - 8} y={y(max * f) + 3} textAnchor="end">{ms(max * f)}</text>
              </g>
            ))}
            {points.map((p, i) =>
              i % labelEvery === 0 ? (
                <text key={i} x={x(i)} y={height - 6} textAnchor="middle">{timeLabel(p.start, span)}</text>
              ) : null,
            )}
          </g>
          <path d={path('p95_ms')} fill="none" stroke="var(--agent)" strokeWidth={2} strokeLinejoin="round" />
          <path d={path('p50_ms')} fill="none" stroke="var(--tool)" strokeWidth={2} strokeLinejoin="round" />
          {points.map((p, i) => (p.p95_ms === null ? null : (
            <g key={'d' + i}>
              <circle cx={x(i)} cy={y(p.p95_ms)} r={2.5} fill="var(--agent)" />
              <circle cx={x(i)} cy={y(p.p50_ms ?? 0)} r={2.5} fill="var(--tool)" />
            </g>
          )))}
          {l95 && <text x={x(l95.i) + 6} y={y(l95.v) + (labelsClash ? -4 : 4)} fill="var(--text-2)" fontSize={11}>P95</text>}
          {l50 && <text x={x(l50.i) + 6} y={y(l50.v) + (labelsClash ? 12 : 4)} fill="var(--text-2)" fontSize={11}>P50</text>}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />
              {points[hover].p95_ms !== null && <circle cx={x(hover)} cy={y(points[hover].p95_ms!)} r={5} fill="var(--agent)" stroke="var(--panel-solid)" strokeWidth={2} />}
              {points[hover].p50_ms !== null && <circle cx={x(hover)} cy={y(points[hover].p50_ms!)} r={5} fill="var(--tool)" stroke="var(--panel-solid)" strokeWidth={2} />}
            </g>
          )}
        </svg>
      )}
      {hover !== null && points[hover] && (
        <Tooltip x={x(hover)} y={y(points[hover].p95_ms ?? 0)}>
          <div className="t-title">{timeLabel(points[hover].start, span)}</div>
          {points[hover].traces === 0 ? (
            <div>No traces in this window</div>
          ) : (
            <>
              <div className="t-row"><span><i className="swatch" style={{ background: 'var(--agent)' }} /> P95</span><b>{ms(points[hover].p95_ms)}</b></div>
              <div className="t-row"><span><i className="swatch" style={{ background: 'var(--tool)' }} /> P50 (median)</span><b>{ms(points[hover].p50_ms)}</b></div>
              <div className="t-row"><span>Traces</span><b>{points[hover].traces}</b></div>
            </>
          )}
        </Tooltip>
      )}
    </div>
  )
}

/* -------------------------------------------------------------- Histogram */
export function Histogram({
  bins,
  p50,
  p95,
  height = 200,
}: {
  bins: { from_ms: number; to_ms: number; traces: number }[]
  p50: number
  p95: number
  height?: number
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { l: 8, r: 8, t: 22, b: 24 }
  const iw = Math.max(0, w - pad.l - pad.r)
  const ih = height - pad.t - pad.b
  const max = Math.max(...bins.map((b) => b.traces), 1)
  const n = bins.length || 1
  const slot = iw / n
  const lo = bins[0]?.from_ms ?? 0
  const hi = bins[bins.length - 1]?.to_ms ?? 1
  const xv = (v: number) => pad.l + ((v - lo) / Math.max(hi - lo, 0.001)) * iw

  return (
    <div className="chart-wrap" ref={ref} onMouseLeave={() => setHover(null)}>
      {w > 0 && bins.length > 0 && (
        <svg width={w} height={height} role="img" aria-label="How many traces took how long">
          {bins.map((b, i) => {
            const h = (b.traces / max) * ih
            const mid = (b.from_ms + b.to_ms) / 2
            const fill = mid > p95 ? 'var(--agent)' : 'var(--llm)'
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                <rect x={pad.l + slot * i + 1} y={pad.t + ih - h} width={Math.max(1, slot - 2)} height={Math.max(h, b.traces ? 2 : 0)} rx={4} fill={fill} opacity={hover === null || hover === i ? 1 : 0.45} />
                <rect x={pad.l + slot * i} y={pad.t} width={slot} height={ih} fill="transparent" />
              </g>
            )
          })}
          {[{ v: p50, label: 'P50' }, { v: p95, label: 'P95' }].map((m) => (
            <g key={m.label}>
              <line x1={xv(m.v)} x2={xv(m.v)} y1={pad.t - 4} y2={pad.t + ih} stroke="rgba(255,255,255,0.5)" strokeDasharray="3 3" />
              <text x={xv(m.v)} y={pad.t - 8} textAnchor="middle" fill="var(--text-2)" fontSize={11}>{m.label}</text>
            </g>
          ))}
          <g className="axis">
            <text x={pad.l} y={height - 6}>{ms(lo)}</text>
            <text x={w - pad.r} y={height - 6} textAnchor="end">{ms(hi)}</text>
          </g>
        </svg>
      )}
      {hover !== null && bins[hover] && (
        <Tooltip x={pad.l + slot * hover + slot / 2} y={pad.t + ih - (bins[hover].traces / max) * ih}>
          <div className="t-title">{ms(bins[hover].from_ms)} – {ms(bins[hover].to_ms)}</div>
          <div className="t-row"><span>Traces</span><b>{bins[hover].traces}</b></div>
        </Tooltip>
      )}
    </div>
  )
}
