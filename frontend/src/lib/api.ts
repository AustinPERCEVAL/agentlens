import { useCallback, useEffect, useState } from 'react'

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

export type TraceRow = {
  trace_id: string
  start_time: string
  root_name: string | null
  duration_ms: number | null
  input_preview: string | null
  input_tokens: number
  output_tokens: number
  cost_usd: number
  has_error: boolean
  span_count: number
  tool_calls: number
  llm_calls: number
}

export type SpanRow = {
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

export type Summary = {
  traces: number
  p50_ms: number
  p95_ms: number
  trace_error_rate: number
  input_tokens: number
  output_tokens: number
  cost_usd: number
}

export type ProjectInfo = {
  id: number
  name: string
  spans: number
  traces: number
  first_seen: string | null
  last_seen: string | null
}

export type TimePoint = {
  start: string
  traces: number
  errors: number
  p50_ms: number | null
  p95_ms: number | null
  tokens: number
  cost_usd: number
}

export type TimeRange = 'auto' | '15m' | '1h' | '24h' | '7d'

export type Timeseries = {
  range: TimeRange
  from: string
  to: string
  bucket_seconds: number
  points: TimePoint[]
}

export type Operation = {
  kind: string
  name: string
  calls: number
  errors: number
  avg_ms: number
  p95_ms: number
  tokens: number
  cost_usd: number
}

export type ModelStat = {
  model: string
  calls: number
  errors: number
  input_tokens: number
  output_tokens: number
  cost_usd: number
  avg_ms: number
}

export type Breakdown = {
  operations: Operation[]
  models: ModelStat[]
  latency_histogram: { from_ms: number; to_ms: number; traces: number }[]
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function describeStatus(status: number): string {
  if (status === 401) return 'That API key was not accepted. Check it, or create a new one.'
  if (status === 429) return 'Too many requests. Retrying automatically.'
  if (status >= 500) return `The API had a problem (HTTP ${status}). Retrying automatically.`
  return `API request failed (HTTP ${status}).`
}

export function describeError(e: unknown): string {
  if (e instanceof TypeError) {
    return `Cannot reach the API at ${API_URL}. Is Docker running? Try: docker compose up -d --wait`
  }
  return e instanceof Error ? e.message : String(e)
}

export async function apiGet<T>(path: string, key: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(API_URL + path, {
    headers: { Authorization: 'Bearer ' + key },
    signal,
  })

  if (!res.ok) throw new ApiError(res.status, describeStatus(res.status))

  return (await res.json()) as T
}

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(API_URL + '/health')
    return res.ok
  } catch {
    return false
  }
}

type Result<T> = {
  data: T | null
  error: string
  status: number | null
  loading: boolean
  reload: () => void
}

/**
 * Fetch `path` with the API key and refresh it every `intervalMs` while
 * `live` is on. Keeps the last good data on screen if a refresh fails.
 */
export function usePolling<T>(
  path: string | null,
  key: string,
  intervalMs: number,
  live = true,
): Result<T> {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string; status: number | null }>({
    path: null,
    data: null,
    error: '',
    status: null,
  })
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!path || !key) return

    const ctrl = new AbortController()

    const load = () => {
      apiGet<T>(path, key, ctrl.signal)
        .then((data) => {
          if (!ctrl.signal.aborted) setState({ path, data, error: '', status: null })
        })
        .catch((e: unknown) => {
          if (ctrl.signal.aborted) return
          setState((s) => ({
            ...s,
            path,
            error: describeError(e),
            status: e instanceof ApiError ? e.status : 0,
          }))
        })
    }

    load()
    const id = live && intervalMs > 0 ? setInterval(load, intervalMs) : undefined

    return () => {
      ctrl.abort()
      if (id) clearInterval(id)
    }
  }, [path, key, intervalMs, live, tick])

  const current = state.path === path
  return {
    data: current ? state.data : null,
    error: current ? state.error : '',
    status: current ? state.status : null,
    loading: Boolean(path && key) && (!current || (state.data === null && !state.error)),
    reload,
  }
}
