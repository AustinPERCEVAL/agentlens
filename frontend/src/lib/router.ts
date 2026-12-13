import { useEffect, useState } from 'react'

export type Route =
  | { page: 'overview' }
  | { page: 'traces'; traceId?: string; spanId?: string; q?: string; errors?: boolean }
  | { page: 'evals'; caseId?: string }
  | { page: 'guide' }

export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?')
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  const params = new URLSearchParams(query)

  switch (parts[0]) {
    case 'traces':
      return {
        page: 'traces',
        traceId: parts[1],
        spanId: parts[2],
        q: params.get('q') ?? undefined,
        errors: params.get('errors') === '1' || undefined,
      }
    case 'evals':
      return { page: 'evals', caseId: parts[1] }
    case 'guide':
      return { page: 'guide' }
    default:
      return { page: 'overview' }
  }
}

export function href(route: Route): string {
  switch (route.page) {
    case 'traces': {
      const params = new URLSearchParams()
      if (route.q) params.set('q', route.q)
      if (route.errors) params.set('errors', '1')
      const qs = params.toString()
      return '#/traces' + (route.traceId ? '/' + route.traceId : '') + (route.spanId ? '/' + route.spanId : '') + (qs ? '?' + qs : '')
    }
    case 'evals':
      return '#/evals' + (route.caseId ? '/' + encodeURIComponent(route.caseId) : '')
    case 'guide':
      return '#/guide'
    default:
      return '#/'
  }
}

export function navigate(route: Route) {
  window.location.hash = href(route)
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))

  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  return route
}
