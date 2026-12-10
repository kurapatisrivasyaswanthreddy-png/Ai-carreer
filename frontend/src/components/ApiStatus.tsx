import { useEffect, useState } from 'react'
import { fetchHealth } from '../services/auth'

type State = 'checking' | 'ok' | 'degraded' | 'offline'

const LABELS: Record<State, { text: string; dot: string }> = {
  checking: { text: 'Checking API…', dot: 'bg-slate-400' },
  ok: { text: 'API and database online', dot: 'bg-emerald-500' },
  degraded: { text: 'API online, database unavailable', dot: 'bg-amber-500' },
  offline: { text: 'API offline', dot: 'bg-rose-500' },
}

/** Live backend health indicator, driven by GET /api/health. */
export function ApiStatus() {
  const [state, setState] = useState<State>('checking')

  useEffect(() => {
    let cancelled = false
    fetchHealth()
      .then((h) => !cancelled && setState(h.database === 'ok' ? 'ok' : 'degraded'))
      .catch((err) => {
        if (cancelled) return
        // /health answers 503 with a body when the DB is down.
        setState(err?.response?.status === 503 ? 'degraded' : 'offline')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const { text, dot } = LABELS[state]
  return (
    <span className="inline-flex items-center gap-2 text-xs text-slate-500" role="status">
      <span className={`size-2 rounded-full ${dot}`} aria-hidden />
      {text}
    </span>
  )
}
