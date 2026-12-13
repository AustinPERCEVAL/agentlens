type Props = { name: IconName; size?: number; className?: string }

export type IconName =
  | 'overview' | 'traces' | 'evals' | 'guide' | 'search' | 'key' | 'copy' | 'check'
  | 'x' | 'alert' | 'clock' | 'bolt' | 'coins' | 'tokens' | 'layers' | 'pause' | 'play'
  | 'arrow' | 'link' | 'agent' | 'llm' | 'tool' | 'spark' | 'logout' | 'refresh' | 'command' | 'info' | 'docker'

const PATHS: Record<IconName, string> = {
  overview: 'M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z',
  traces: 'M4 6h10M4 12h16M4 18h7M17 4v4M20 15v6M14 18h-0',
  evals: 'M9 12l2 2 4-4M12 3l7 3v5c0 4.4-3 8.4-7 10-4-1.6-7-5.6-7-10V6l7-3Z',
  guide: 'M12 6.5C10.5 5 8 4.5 4 4.5v14c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-14c-4 0-6.5.5-8 2Zm0 0v14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 2-4-4',
  key: 'M15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-2.2 2.6L20 19m-3-3 2-2m-4 0 2 2',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6 6 18',
  alert: 'M12 9v4m0 4h.01M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4.5l3 2',
  bolt: 'M13 3 4 14h7l-1 7 9-11h-7l1-7Z',
  coins: 'M9 10c3.3 0 6-1.3 6-3s-2.7-3-6-3-6 1.3-6 3 2.7 3 6 3Zm-6-3v5c0 1.7 2.7 3 6 3m6-8v2m-3 4c0 1.7 2.7 3 6 3s6-1.3 6-3-2.7-3-6-3-6 1.3-6 3Zm0 0v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5',
  tokens: 'M4 7h16M4 12h10M4 17h13',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  pause: 'M9 5v14M15 5v14',
  play: 'M7 5v14l11-7L7 5Z',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  agent: 'M12 3v3m-6 4a6 6 0 0 1 12 0v5a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-5Zm3 2h.01M15 12h.01M9 21h6',
  llm: 'M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Zm0 0v18M4 7.5l8 4.5 8-4.5',
  tool: 'M14.7 6.3a4 4 0 0 0-5.2 5.2L3 18l3 3 6.5-6.5a4 4 0 0 0 5.2-5.2l-2.4 2.4-2.6-.6-.6-2.6 2.6-2.2Z',
  spark: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11',
  refresh: 'M20 11A8 8 0 0 0 5.3 7M4 4v4h4m-4 5a8 8 0 0 0 14.7 4M20 20v-4h-4',
  command: 'M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-11v6m0-9h.01',
  docker: 'M3 12h17s1-3-2-3.5c0-2-2-2.5-2-2.5s-1 2 0 3.5M4 12c0 4 3 7 8 7 5.5 0 8-4 8.5-7M5 9h3v3H5zm3 0h3v3H8zm3 0h3v3h-3zm-3-3h3v3H8zm3 0h3v3h-3z',
}

export function Icon({ name, size = 18, className }: Props) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
