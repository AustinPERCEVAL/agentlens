/** Decorative hero art: a lens made of orbiting spans. Pure SVG + CSS. */
export function LensArt() {
  const rings = [
    { r: 190, dur: 60, dots: 3, color: '#9887ef', dash: '2 10' },
    { r: 150, dur: 42, dots: 4, color: '#338ced', dash: '' },
    { r: 110, dur: 30, dots: 3, color: '#00b894', dash: '1 6' },
    { r: 72, dur: 20, dots: 2, color: '#b9adff', dash: '' },
  ]

  return (
    <svg className="lens-art" viewBox="-220 -220 440 440" role="img" aria-label="AgentLens">
      <defs>
        <radialGradient id="core" r="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.25" stopColor="#b1a4f6" stopOpacity="0.9" />
          <stop offset="0.6" stopColor="#338ced" stopOpacity="0.35" />
          <stop offset="1" stopColor="#338ced" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ringG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9887ef" />
          <stop offset="0.5" stopColor="#338ced" />
          <stop offset="1" stopColor="#00b894" />
        </linearGradient>
        <filter id="soft"><feGaussianBlur stdDeviation="3" /></filter>
      </defs>
      <style>{`
        .spin { transform-origin: 0 0; animation: lensSpin linear infinite; }
        .spin.rev { animation-direction: reverse; }
        .breathe { transform-origin: 0 0; animation: breathe 6s ease-in-out infinite; }
        @keyframes lensSpin { to { transform: rotate(360deg); } }
        @keyframes breathe { 50% { transform: scale(1.08); opacity: .8; } }
        @media (prefers-reduced-motion: reduce) { .spin, .breathe { animation: none; } }
      `}</style>
      <circle r="120" fill="url(#core)" className="breathe" />
      {rings.map((ring, i) => (
        <g key={i} className={'spin ' + (i % 2 ? 'rev' : '')} style={{ animationDuration: ring.dur + 's' }}>
          <circle r={ring.r} fill="none" stroke={i === 1 ? 'url(#ringG)' : ring.color} strokeOpacity={i === 1 ? 0.9 : 0.35} strokeWidth={i === 1 ? 2.5 : 1.2} strokeDasharray={ring.dash || undefined} />
          {Array.from({ length: ring.dots }, (_, d) => {
            const a = (d / ring.dots) * Math.PI * 2 + i
            return (
              <g key={d}>
                <circle cx={Math.cos(a) * ring.r} cy={Math.sin(a) * ring.r} r={9} fill={ring.color} opacity={0.35} filter="url(#soft)" />
                <circle cx={Math.cos(a) * ring.r} cy={Math.sin(a) * ring.r} r={4.5} fill={ring.color} />
              </g>
            )
          })}
        </g>
      ))}
      <circle r="34" fill="#0d0c22" stroke="url(#ringG)" strokeWidth="3" />
      <circle r="13" fill="url(#ringG)" />
      <circle cx="-10" cy="-10" r="4" fill="#fff" opacity="0.85" />
    </svg>
  )
}
