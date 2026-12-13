import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export function InfoTip({ children, label = 'What does this mean?' }: { children: ReactNode; label?: string }) {
  return (
    <span className="tip" tabIndex={0} aria-label={label}>
      <Icon name="info" size={14} />
      <span className="tip-body" role="tooltip">{children}</span>
    </span>
  )
}

export function CopyButton({ text, label = 'Copy', small = true }: { text: string; label?: string; small?: boolean }) {
  const [done, setDone] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const area = document.createElement('textarea')
      area.value = text
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      area.remove()
    }
    setDone(true)
    setTimeout(() => setDone(false), 1400)
  }

  return (
    <button type="button" className={'btn ' + (small ? 'small' : '')} onClick={copy} aria-label={label}>
      <Icon name={done ? 'check' : 'copy'} size={14} />
      {done ? 'Copied' : label}
    </button>
  )
}

export function CommandLine({ cmd }: { cmd: string }) {
  return (
    <div className="copy-line">
      <span className="prompt">$</span>
      <code>{cmd}</code>
      <CopyButton text={cmd} />
    </div>
  )
}

/** Animates a number from its previous value to the new one. */
export function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)

  useEffect(() => {
    const start = performance.now()
    const a = from.current
    const b = value
    let raf = 0

    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 700)
      const eased = 1 - Math.pow(1 - p, 3)
      setShown(a + (b - a) * eased)
      if (p < 1) raf = requestAnimationFrame(step)
      else from.current = b
    }

    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])

  return <>{format(shown)}</>
}

export function Skeleton({ h = 16, w = '100%', r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />
}

export function Empty({ icon = 'spark', title, children }: { icon?: Parameters<typeof Icon>[0]['name']; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="kpi-icon" style={{ width: 52, height: 52, borderRadius: 16, background: 'rgba(152,135,239,0.12)', color: 'var(--agent)' }}>
        <Icon name={icon} size={24} />
      </div>
      <h3>{title}</h3>
      {children}
    </div>
  )
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="logoG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9887ef" />
          <stop offset=".55" stopColor="#338ced" />
          <stop offset="1" stopColor="#00c2a0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="#14122e" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="url(#logoG)" strokeWidth="5" />
      <circle cx="32" cy="32" r="7" fill="url(#logoG)" />
      <circle cx="26" cy="26" r="2.4" fill="#fff" opacity=".85" />
    </svg>
  )
}
