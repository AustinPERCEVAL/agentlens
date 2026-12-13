import { useEffect, useMemo, useRef, useState } from 'react'
import type { TraceRow } from '../lib/api'
import { cleanInput, shortName, timeAgo } from '../lib/format'
import { Icon, type IconName } from './Icon'

export type Command = {
  id: string
  group: string
  label: string
  hint?: string
  icon: IconName
  run: () => void
  keywords?: string
}

export function CommandPalette({
  open,
  onClose,
  commands,
  traces,
  onOpenTrace,
}: {
  open: boolean
  onClose: () => void
  commands: Command[]
  traces: TraceRow[]
  onOpenTrace: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = (s: string) => !q || s.toLowerCase().includes(q)
    const cmd = commands.filter((c) => match(c.label + ' ' + (c.keywords ?? '')))
    const tr: Command[] = traces
      .filter((t) => match((cleanInput(t.input_preview) ?? '') + ' ' + (t.root_name ?? '') + ' ' + t.trace_id))
      .slice(0, 8)
      .map((t) => ({
        id: 'trace-' + t.trace_id,
        group: 'Recent traces',
        label: cleanInput(t.input_preview) ?? shortName(t.root_name),
        hint: (t.has_error ? 'failed · ' : '') + timeAgo(t.start_time),
        icon: t.has_error ? 'alert' : 'traces',
        run: () => onOpenTrace(t.trace_id),
      }))
    return [...cmd, ...tr]
  }, [query, commands, traces, onOpenTrace])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 10)
  }, [open])

  if (!open) return null

  const choose = (c: Command | undefined) => {
    if (!c) return
    onClose()
    setQuery('')
    c.run()
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => Math.min(items.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(items[Math.min(index, items.length - 1)])
    } else if (e.key === 'Escape') {
      onClose()
    }
  }

  let lastGroup = ''

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Icon name="search" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
            onKeyDown={onKey}
            placeholder="Jump to a page, a trace, or an action…"
            aria-label="Search commands"
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette-list" role="listbox">
          {items.length === 0 && <div className="panel-sub" style={{ padding: 16 }}>No matches.</div>}
          {items.map((c, i) => {
            const header = c.group !== lastGroup ? <div className="palette-group">{c.group}</div> : null
            lastGroup = c.group
            return (
              <div key={c.id}>
                {header}
                <button
                  className={'palette-item ' + (i === index ? 'on' : '')}
                  role="option"
                  aria-selected={i === index}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => choose(c)}
                >
                  <Icon name={c.icon} size={16} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.label}</span>
                  {c.hint && <span className="hint">{c.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
        <div className="palette-foot">
          <span><kbd>↑</kbd> <kbd>↓</kbd> move</span>
          <span><kbd>enter</kbd> open</span>
          <span><kbd>g</kbd> then <kbd>o</kbd>/<kbd>t</kbd>/<kbd>e</kbd>/<kbd>h</kbd> jump to a page</span>
        </div>
      </div>
    </div>
  )
}
