import { useEffect, useState } from 'react'
import { API_URL, ApiError, apiGet, checkHealth, describeError, type ProjectInfo } from '../lib/api'
import { Icon } from '../components/Icon'
import { LensArt } from '../components/LensArt'
import { CommandLine, Logo } from '../components/ui'

export function Welcome({ onKey, reason }: { onKey: (key: string) => void; reason?: string }) {
  const [health, setHealth] = useState<boolean | null>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState(reason ?? '')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    let alive = true
    const ping = () => checkHealth().then((ok) => alive && setHealth(ok))
    ping()
    const id = setInterval(ping, 3000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const key = value.trim()
    if (!key) return
    setChecking(true)
    setError('')
    try {
      await apiGet<ProjectInfo>('/api/project', key)
      onKey(key)
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'That key was not accepted. Copy the whole al_... line, or run the demo command again for a new one.' : describeError(err))
    } finally {
      setChecking(false)
    }
  }

  const step = health ? 2 : 1

  return (
    <div className="welcome">
      <div className="fade-in">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28 }}>
          <Logo size={40} />
          <div>
            <div className="brand-name">AgentLens</div>
            <div className="brand-tag">Observability for AI agents</div>
          </div>
        </div>
        <h1>
          See inside your <span className="gradient-text">AI agents.</span>
        </h1>
        <p className="lede">
          Every request your agent handles becomes a <b>trace</b>: which model it asked, which tools it called,
          how long each step took, what it cost, and exactly where it failed.
        </p>
        <div className="feature-row" style={{ marginBottom: 30 }}>
          <span><Icon name="layers" size={16} /> Step-by-step timelines</span>
          <span><Icon name="bolt" size={16} /> Latency &amp; cost</span>
          <span><Icon name="evals" size={16} /> PR quality gate</span>
        </div>

        <div className="panel welcome-card">
          <div className="steps">
            <div className={'step ' + (health ? 'done' : 'now')}>
              <div className="step-num">{health ? <Icon name="check" size={16} /> : '1'}</div>
              <div>
                <h4>Start AgentLens</h4>
                {health ? (
                  <p>The API is running at <code>{API_URL}</code>.</p>
                ) : (
                  <>
                    <p>{health === null ? 'Checking the API…' : <>The API at <code>{API_URL}</code> is not answering yet. Start Docker Desktop, then run:</>}</p>
                    {health === false && <CommandLine cmd="docker compose up -d --build --wait" />}
                  </>
                )}
              </div>
            </div>
            <div className={'step ' + (step === 2 ? 'now' : '')}>
              <div className="step-num">2</div>
              <div>
                <h4>Create a key and send demo traffic</h4>
                <p>One command, no Python needed. It prints your API key at the end.</p>
                <CommandLine cmd="docker compose run --rm demo" />
              </div>
            </div>
            <div className="step">
              <div className="step-num">3</div>
              <div>
                <h4>Paste your API key</h4>
                <form className="key-input" onSubmit={submit}>
                  <input
                    type="password"
                    placeholder="al_..."
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    aria-label="API key"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button className="btn primary" disabled={!value.trim() || checking}>
                    {checking ? 'Checking…' : 'Open dashboard'} <Icon name="arrow" size={16} />
                  </button>
                </form>
                {error && <p style={{ color: '#ffb1b1', margin: '8px 0 0' }}>{error}</p>}
                <p style={{ fontSize: 12.5, color: 'var(--text-3)', margin: '8px 0 0' }}>
                  The key stays in this browser only. Already have one from <code>python -m app.seed</code>? That works too.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="art-col">
        <LensArt />
      </div>
    </div>
  )
}
