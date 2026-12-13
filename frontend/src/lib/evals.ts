export type EvalResult = {
  case_id: string
  repeat: number
  passed: boolean
  checks: Record<string, boolean>
  judge: { pass: boolean; reason: string } | null
  answer: string
  tools: string[]
  latency_ms: number
  error: string | null
}

export type EvalCase = {
  id: string
  input: string
  expect: Record<string, unknown>
  rubric?: string
}

export type EvalReport = {
  baseline: {
    dataset: string
    dataset_version: number
    repeats: number
    pass_rate: number
    ci_low: number
    ci_high: number
    p95_latency_ms: number
    flaky_cases: string[]
    results: EvalResult[]
  }
  dataset: { name?: string; version?: number; cases: EvalCase[] }
}

export type CaseSummary = {
  id: string
  category: string
  input: string
  rubric: string
  expect: Record<string, unknown>
  runs: EvalResult[]
  passed: number
  flaky: boolean
}

const CATEGORY_RULES: [RegExp, string][] = [
  [/inject/, 'Prompt injection'],
  [/pii/, 'Privacy (PII)'],
  [/dispute|charge|bill/, 'Billing disputes'],
  [/missing/, 'Missing orders'],
  [/policy/, 'Policy questions'],
  [/cancel/, 'Cancellations'],
  [/refund/, 'Refunds'],
  [/return|opened|defect/, 'Returns'],
  [/status|track/, 'Order tracking'],
  [/multipart/, 'Multi-intent'],
  [/offtopic|off-topic/, 'Off-topic'],
]

export function categoryOf(id: string): string {
  const lower = id.toLowerCase()
  for (const [re, label] of CATEGORY_RULES) if (re.test(lower)) return label
  return 'Other'
}

export function summarizeCases(report: EvalReport): CaseSummary[] {
  const byCase = new Map<string, EvalResult[]>()
  for (const r of report.baseline.results) {
    const list = byCase.get(r.case_id) ?? []
    list.push(r)
    byCase.set(r.case_id, list)
  }

  const defs = new Map(report.dataset.cases.map((c) => [c.id, c]))
  const ids = report.dataset.cases.length > 0 ? report.dataset.cases.map((c) => c.id) : [...byCase.keys()]

  return ids.map((id) => {
    const runs = byCase.get(id) ?? []
    const def = defs.get(id)
    const passed = runs.filter((r) => r.passed).length
    return {
      id,
      category: categoryOf(id),
      input: def?.input ?? '',
      rubric: def?.rubric ?? '',
      expect: def?.expect ?? {},
      runs,
      passed,
      flaky: passed > 0 && passed < runs.length,
    }
  })
}
