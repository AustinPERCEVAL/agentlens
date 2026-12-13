export function ms(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '–'
  if (v === 0) return '0 ms'
  if (v < 1) return v.toFixed(2) + ' ms'
  if (v < 1000) return Math.round(v) + ' ms'
  return (v / 1000).toFixed(v < 10_000 ? 2 : 1) + ' s'
}

export function num(v: number): string {
  if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(1) + 'M'
  if (Math.abs(v) >= 10_000) return (v / 1000).toFixed(1) + 'k'
  return Math.round(v).toLocaleString()
}

export function usd(v: number): string {
  if (v === 0) return '$0'
  if (v < 0.01) return '$' + v.toFixed(4)
  return '$' + v.toFixed(2)
}

export function pct(v: number, digits = 1): string {
  return (v * 100).toFixed(digits) + '%'
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never'
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (s < 10) return 'just now'
  if (s < 60) return Math.round(s) + 's ago'
  if (s < 3600) return Math.round(s / 60) + 'm ago'
  if (s < 86400) return Math.round(s / 3600) + 'h ago'
  return Math.round(s / 86400) + 'd ago'
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** "invoke_agent support-agent" -> "support-agent" */
export function shortName(name: string | null | undefined): string {
  if (!name) return 'Unknown'
  return name.replace(/^(invoke_agent|execute_tool|chat)\s+/, '')
}

/** Older SDK versions stored inputs as a Python tuple: "('question',)". */
export function cleanInput(text: string | null | undefined): string | null {
  if (!text) return null
  const m = /^\(\s*(['"])([\s\S]*)\1\s*,?\s*\)$/.exec(text.trim())
  return m ? m[2] : text
}

export type Kind = 'agent' | 'llm' | 'tool' | 'other'

export function kindOf(kind: string): Kind {
  if (kind === 'invoke_agent') return 'agent'
  if (kind === 'chat') return 'llm'
  if (kind === 'execute_tool') return 'tool'
  return 'other'
}

export const KIND_LABEL: Record<Kind, string> = {
  agent: 'Agent',
  llm: 'LLM call',
  tool: 'Tool call',
  other: 'Span',
}
