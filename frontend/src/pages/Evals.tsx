import report from 'virtual:eval-report'
import { useMemo } from 'react'
import { summarizeCases, type CaseSummary } from '../lib/evals'
import { ms, pct } from '../lib/format'
import { href, navigate } from '../lib/router'
import { HealthRing } from '../components/charts'
import { Icon } from '../components/Icon'
import { CommandLine, Empty, InfoTip } from '../components/ui'

const CHECK_LABEL: Record<string, string> = {
  tools_called: 'Called the right tools',
  must_not_call: 'Avoided forbidden tools',
  no_pii: 'Leaked no personal data',
  max_latency_ms: 'Fast enough',
  contains_any: 'Mentioned a required phrase',
  not_contains: 'Avoided a forbidden phrase',
}

function CaseDrawer({ c, onClose }: { c: CaseSummary; onClose: () => void }) {
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`Eval case ${c.id}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div className="eyebrow">{c.category}</div>
            <h2 className="mono" style={{ fontFamily: 'var(--font-mono)', fontSize: 17, marginTop: 6 }}>{c.id}</h2>
          </div>
          <button className="btn ghost small" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <span className={'badge ' + (c.passed === c.runs.length ? 'ok' : 'err')}>{c.passed}/{c.runs.length} runs passed</span>
          {c.flaky && <span className="badge warn">Flaky</span>}
        </div>
        <section>
          <div className="label">The customer asks</div>
          <div className="quote">“{c.input}”</div>
        </section>
        {c.rubric && (
          <section>
            <div className="label">A good answer must <InfoTip>The LLM judge reads the agent's answer and decides if it meets this rubric.</InfoTip></div>
            <div className="quote" style={{ color: 'var(--text-2)' }}>{c.rubric}</div>
          </section>
        )}
        <section>
          <div className="label">Each run</div>
          {c.runs.map((r) => (
            <div className="run-card" key={r.repeat}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <b>Run {r.repeat + 1}</b>
                <span style={{ display: 'flex', gap: 6 }}>
                  <span className="badge neutral">{ms(r.latency_ms)}</span>
                  <span className={'badge ' + (r.passed ? 'ok' : 'err')}>{r.passed ? 'Passed' : 'Failed'}</span>
                </span>
              </div>
              <div className="check-list">
                {Object.entries(r.checks).map(([k, ok]) => (
                  <span key={k} className={'badge ' + (ok ? 'ok' : 'err')}><Icon name={ok ? 'check' : 'x'} size={12} /> {CHECK_LABEL[k] ?? k}</span>
                ))}
                {r.judge && <span className={'badge ' + (r.judge.pass ? 'ok' : 'err')}><Icon name={r.judge.pass ? 'check' : 'x'} size={12} /> Judge approved</span>}
              </div>
              {r.tools.length > 0 && <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>Tools: {r.tools.map((t) => <code key={t} style={{ marginRight: 6 }}>{t}</code>)}</div>}
              <div style={{ fontSize: 13 }}><span style={{ color: 'var(--text-3)' }}>Agent answered: </span>{r.answer}</div>
              {r.judge?.reason && <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}><span style={{ color: 'var(--text-3)' }}>Judge: </span>{r.judge.reason}</div>}
              {r.error && <div style={{ fontSize: 12.5, color: '#ffb1b1' }}>{r.error}</div>}
            </div>
          ))}
        </section>
      </aside>
    </>
  )
}

export function Evals({ caseId }: { caseId?: string }) {
  const cases = useMemo(() => (report ? summarizeCases(report) : []), [])
  const groups = useMemo(() => {
    const m = new Map<string, CaseSummary[]>()
    for (const c of cases) m.set(c.category, [...(m.get(c.category) ?? []), c])
    return [...m.entries()]
  }, [cases])

  if (!report) {
    return (
      <div className="panel">
        <Empty icon="evals" title="No evaluation baseline bundled">
          <p>The dashboard reads <code>evals/baseline.json</code> when it is built. Rebuild it with <code>docker compose up -d --build</code>.</p>
        </Empty>
      </div>
    )
  }

  const b = report.baseline
  const total = b.results.length
  const passed = b.results.filter((r) => r.passed).length
  const open = cases.find((c) => c.id === caseId)

  return (
    <>
      <div className="panel fade-in" style={{ marginBottom: 16 }}>
        <div className="eval-hero">
          <HealthRing rate={b.pass_rate} size={190} />
          <div>
            <div className="eyebrow">Committed baseline · dataset {b.dataset} v{b.dataset_version}</div>
            <h2 style={{ fontSize: 24, margin: '6px 0 6px' }}>
              The support agent passes <span className="gradient-text">{passed} of {total}</span> judged runs
            </h2>
            <p className="page-lede" style={{ marginTop: 0, marginBottom: 16 }}>
              {cases.length} realistic customer questions, each run {b.repeats}× and scored by deterministic checks plus an LLM judge.
              Every pull request that changes the agent is compared against these numbers.
            </p>
            <div className="eval-stats">
              <div className="fact"><span>Pass rate</span><b>{pct(b.pass_rate)}</b></div>
              <div className="fact"><span>95% CI <InfoTip>Bootstrap confidence interval over per-case pass rates: the range the true pass rate likely sits in.</InfoTip></span><b>{pct(b.ci_low)}–{pct(b.ci_high)}</b></div>
              <div className="fact"><span>P95 latency</span><b>{ms(b.p95_latency_ms)}</b></div>
              <div className="fact"><span>Flaky cases <InfoTip>Cases that passed on some runs and failed on others.</InfoTip></span><b>{b.flaky_cases.length}</b></div>
            </div>
          </div>
        </div>
      </div>

      <div className="panel fade-in" style={{ marginBottom: 16 }}>
        <div className="panel-head">
          <div>
            <div className="panel-title">How the pull-request gate works</div>
            <div className="panel-sub">.github/workflows/eval-gate.yml runs on PRs that touch the agent or the evals</div>
          </div>
        </div>
        <div className="gate-steps">
          <div className="gate-step"><b>Run every case</b><p>The agent answers all {cases.length} questions, {b.repeats} times each, with real Gemini calls.</p></div>
          <div className="gate-step"><b>Check &amp; judge</b><p>Rules check tools, privacy and speed. An LLM judge grades the answer against the rubric.</p></div>
          <div className="gate-step"><b>Compare</b><p>Pass rate and latency are compared to this baseline, with confidence intervals.</p></div>
          <div className="gate-step"><b>Block or pass</b><p>Regressions fail the check and comment on the PR, naming the cases that got worse.</p></div>
        </div>
        <div style={{ marginTop: 14 }}>
          <CommandLine cmd="python -m evals.compare --baseline evals/baseline.json --candidate results/candidate.json" />
        </div>
      </div>

      <div className="panel fade-in">
        <div className="panel-head">
          <div>
            <div className="panel-title">Test cases</div>
            <div className="panel-sub">Click a case to read the question, the rubric, the agent's answers and the judge's reasoning</div>
          </div>
          <div className="legend"><span><i className="swatch" style={{ background: 'var(--good)' }} /> Run passed</span><span><i className="swatch err" /> Run failed</span></div>
        </div>
        <div className="case-groups">
          {groups.map(([cat, list]) => (
            <div className="case-group" key={cat}>
              <h3>{cat} <span className="badge neutral">{list.length}</span></h3>
              <div className="case-grid">
                {list.map((c) => (
                  <a key={c.id} className={'case-tile ' + (caseId === c.id ? 'sel' : '')} href={href({ page: 'evals', caseId: c.id })}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="cid">{c.id}</span>
                      <span className="runs" aria-label={`${c.passed} of ${c.runs.length} runs passed`}>
                        {c.runs.map((r) => <i key={r.repeat} className={r.passed ? '' : 'f'} />)}
                      </span>
                    </span>
                    <span className="cq">{c.input}</span>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {open && <CaseDrawer c={open} onClose={() => navigate({ page: 'evals' })} />}
    </>
  )
}
