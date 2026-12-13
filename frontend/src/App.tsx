import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePolling, type ProjectInfo, type TimeRange, type TraceRow } from './lib/api'
import { num, timeAgo } from './lib/format'
import { href, navigate, useRoute, type Route } from './lib/router'
import { CommandPalette, type Command } from './components/CommandPalette'
import { Icon, type IconName } from './components/Icon'
import { Sky } from './components/Sky'
import { Logo } from './components/ui'
import { Evals } from './pages/Evals'
import { Guide } from './pages/Guide'
import { Overview } from './pages/Overview'
import { Traces } from './pages/Traces'
import { Welcome } from './pages/Welcome'

const KEY_STORAGE = 'al_key'

const PAGES: { page: Route['page']; label: string; sub: string; icon: IconName; key: string }[] = [
  { page: 'overview', label: 'Overview', sub: 'Health, traffic, cost', icon: 'overview', key: 'o' },
  { page: 'traces', label: 'Traces', sub: 'Every agent run, step by step', icon: 'traces', key: 't' },
  { page: 'evals', label: 'Evaluations', sub: 'Quality gate results', icon: 'evals', key: 'e' },
  { page: 'guide', label: 'How it works', sub: 'Pipeline, glossary, commands', icon: 'guide', key: 'h' },
]

const HEADERS: Record<Route['page'], { eyebrow: string; title: React.ReactNode; lede: string }> = {
  overview: {
    eyebrow: 'Overview',
    title: <>How are your <span className="gradient-text">agents</span> doing?</>,
    lede: 'A live picture of every agent run: how many succeed, how fast they are and what they cost. Hover anything with an ⓘ for a plain-English explanation.',
  },
  traces: {
    eyebrow: 'Traces',
    title: <>Follow every <span className="gradient-text">step</span></>,
    lede: 'Pick a run to see what the agent did, in order: which model it asked, which tools it called, how long each step took, and where it broke.',
  },
  evals: {
    eyebrow: 'Evaluations',
    title: <>Is the agent still <span className="gradient-text">right</span>?</>,
    lede: 'The committed evaluation baseline. The pull-request gate re-runs these cases and blocks changes that make answers worse.',
  },
  guide: {
    eyebrow: 'How it works',
    title: <>From your agent to this <span className="gradient-text">screen</span></>,
    lede: 'What happens to a trace after your agent sends it, the commands you will use every day, and the words you will see around the dashboard.',
  },
}

export default function App() {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORAGE) ?? '')
  const [live, setLive] = useState(true)
  const [range, setRange] = useState<TimeRange>('auto')
  const [palette, setPalette] = useState(false)
  const [rejected, setRejected] = useState('')
  const route = useRoute()

  const project = usePolling<ProjectInfo>(key ? '/api/project' : null, key, 10000, live)
  const recent = usePolling<TraceRow[]>(key && palette ? '/api/traces?limit=30' : null, key, 0)

  const signOut = useCallback((reason = '') => {
    localStorage.removeItem(KEY_STORAGE)
    setKey('')
    setRejected(reason)
  }, [])

  const useKey = (k: string) => {
    localStorage.setItem(KEY_STORAGE, k)
    setRejected('')
    setKey(k)
  }

  // Shortcuts: Ctrl/Cmd+K palette, g then o/t/e/h to switch pages.
  useEffect(() => {
    let g = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
        return
      }
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'g') {
        g = true
        clearTimeout(timer)
        timer = setTimeout(() => (g = false), 900)
        return
      }
      if (g) {
        const p = PAGES.find((x) => x.key === e.key)
        if (p) navigate({ page: p.page } as Route)
        g = false
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const commands: Command[] = useMemo(
    () => [
      ...PAGES.map((p) => ({ id: 'go-' + p.page, group: 'Go to', label: p.label, hint: 'g ' + p.key, icon: p.icon, run: () => navigate({ page: p.page } as Route), keywords: p.sub })),
      { id: 'failed', group: 'Actions', label: 'Show failed runs', icon: 'alert' as IconName, run: () => navigate({ page: 'traces', errors: true }), keywords: 'errors failures' },
      { id: 'live', group: 'Actions', label: live ? 'Pause live updates' : 'Resume live updates', icon: (live ? 'pause' : 'play') as IconName, run: () => setLive((l) => !l), keywords: 'refresh polling' },
      { id: 'key', group: 'Actions', label: 'Use a different API key', icon: 'key' as IconName, run: () => signOut(), keywords: 'sign out logout project' },
    ],
    [live, signOut],
  )

  const openTrace = useCallback((id: string) => navigate({ page: 'traces', traceId: id }), [])

  // A key that stops working (e.g. the database was reset) sends you back to setup.
  const stale = project.status === 401
  if (!key || stale) {
    return (
      <>
        <Sky />
        <Welcome
          onKey={useKey}
          reason={stale ? 'Your saved API key is no longer accepted (was the database reset?). Create a new one with step 2.' : rejected}
        />
      </>
    )
  }

  const head = HEADERS[route.page]
  const status = project.error && project.status !== 401 ? 'err' : live ? 'on' : 'off'

  return (
    <>
      <Sky />
      <div className="shell">
        <aside className="sidebar" aria-label="Main navigation">
          <a className="brand" href={href({ page: 'overview' })}>
            <Logo />
            <div>
              <div className="brand-name">AgentLens</div>
              <div className="brand-tag">See inside your AI agents</div>
            </div>
          </a>
          <button className="search-btn" onClick={() => setPalette(true)}>
            <Icon name="search" size={16} /> Search
            <span className="kbd-group"><kbd>Ctrl</kbd> <kbd>K</kbd></span>
          </button>
          <div className="nav-label">Explore</div>
          {PAGES.map((p) => (
            <a key={p.page} href={href({ page: p.page } as Route)} className={'nav-item ' + (route.page === p.page ? 'active' : '')} aria-current={route.page === p.page ? 'page' : undefined}>
              <Icon name={p.icon} />
              <span>
                {p.label}
                <span className="nav-sub">{p.sub}</span>
              </span>
            </a>
          ))}
          <div className="sidebar-foot">
            <button className="project-chip" onClick={() => signOut()} title="Use a different API key">
              <span className="project-avatar">{(project.data?.name ?? '?').slice(0, 1).toUpperCase()}</span>
              <span className="meta">
                <span className="name" style={{ display: 'block' }}>{project.data?.name ?? 'Loading…'}</span>
                <span className="sub">{project.data ? `${num(project.data.traces)} traces · last ${timeAgo(project.data.last_seen)}` : 'project'}</span>
              </span>
              <Icon name="logout" size={16} />
            </button>
          </div>
        </aside>

        <nav className="mobile-nav" aria-label="Main navigation">
          {PAGES.map((p) => (
            <a key={p.page} href={href({ page: p.page } as Route)} className={'nav-item ' + (route.page === p.page ? 'active' : '')}>
              <Icon name={p.icon} size={16} /> {p.label}
            </a>
          ))}
          <button className="nav-item" onClick={() => setPalette(true)} aria-label="Search"><Icon name="search" size={16} /></button>
        </nav>

        <main className="main" id="main">
          <header className="page-head fade-in" key={route.page}>
            <div>
              <div className="eyebrow">{head.eyebrow}{project.data && <> · project <b style={{ color: 'var(--text-2)' }}>{project.data.name}</b></>}</div>
              <h1 className="page-title">{head.title}</h1>
              <p className="page-lede">{head.lede}</p>
            </div>
            <div className="head-actions">
              <span className={'live-pill ' + status} role="status">
                <span className={'dot ' + (status === 'on' ? 'pulse' : '')} />
                {status === 'err' ? 'API UNREACHABLE' : live ? 'LIVE' : 'PAUSED'}
              </span>
              <button className="btn small" onClick={() => setLive((l) => !l)} aria-pressed={!live}>
                <Icon name={live ? 'pause' : 'play'} size={14} /> {live ? 'Pause' : 'Resume'}
              </button>
            </div>
          </header>

          {project.error && project.status !== 401 && (
            <div className="alert" role="alert">
              <Icon name="alert" />
              <div><b>Can't reach AgentLens.</b> {project.error} The page keeps retrying and will recover by itself.</div>
            </div>
          )}

          {route.page === 'overview' && <Overview apiKey={key} live={live} range={range} onRange={setRange} />}
          {route.page === 'traces' && (
            <Traces
              apiKey={key}
              live={live}
              traceId={route.traceId}
              spanId={route.spanId}
              initialQuery={route.q}
              initialErrors={route.errors}
            />
          )}
          {route.page === 'evals' && <Evals caseId={route.caseId} />}
          {route.page === 'guide' && <Guide />}

          <footer className="footer">
            <span>AgentLens · OpenTelemetry-native observability for AI agents</span>
            <span>Press <kbd>Ctrl</kbd> <kbd>K</kbd> to jump anywhere</span>
          </footer>
        </main>
      </div>

      <CommandPalette
        open={palette}
        onClose={() => setPalette(false)}
        commands={commands}
        traces={recent.data ?? []}
        onOpenTrace={openTrace}
      />
    </>
  )
}
