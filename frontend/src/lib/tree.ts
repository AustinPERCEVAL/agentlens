import type { SpanRow } from './api'

export type TreeSpan = SpanRow & { depth: number; startMs: number; isLast: boolean; ancestorsLast: boolean[] }

/** Depth-first order (children by start time), with depth and tree-guide info. */
export function buildTree(spans: SpanRow[]): TreeSpan[] {
  const ids = new Set(spans.map((s) => s.span_id))
  const children = new Map<string | null, SpanRow[]>()

  for (const s of spans) {
    const parent = s.parent_id && ids.has(s.parent_id) ? s.parent_id : null
    const list = children.get(parent) ?? []
    list.push(s)
    children.set(parent, list)
  }

  for (const list of children.values()) {
    list.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
  }

  const out: TreeSpan[] = []
  const walk = (parent: string | null, depth: number, ancestorsLast: boolean[]) => {
    const list = children.get(parent) ?? []
    list.forEach((s, i) => {
      const isLast = i === list.length - 1
      out.push({ ...s, depth, startMs: new Date(s.start_time).getTime(), isLast, ancestorsLast })
      walk(s.span_id, depth + 1, [...ancestorsLast, isLast])
    })
  }
  walk(null, 0, [])

  return out
}

export function errorText(s: SpanRow): string | null {
  const msg = s.attributes['error.message']
  const type = s.attributes['error.type']
  if (typeof msg === 'string' && msg) return typeof type === 'string' && type ? `${type}: ${msg}` : msg
  if (typeof type === 'string' && type) return type
  return null
}
