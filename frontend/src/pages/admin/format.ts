/** Formatting helpers for admin pages. They never invent values: missing data renders as an em dash. */

export const DASH = '—'

/** 0..1 ratio → "87.5%". */
export function pct(ratio: number | null | undefined): string {
  return ratio == null ? DASH : `${Math.round(ratio * 1000) / 10}%`
}

/** Metric value: ratios to 4 dp, other numbers as-is. */
export function metric(v: unknown): string {
  if (v == null) return DASH
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4)
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  if (typeof v === 'string') return v
  return JSON.stringify(v)
}

export function ms(v: number | null | undefined): string {
  if (v == null) return DASH
  return v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`
}

export function shortSha(sha: string | null | undefined): string {
  return sha ? sha.slice(0, 12) : DASH
}

export function label(s: string): string {
  return s.replace(/_/g, ' ')
}

/** Build a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const PAGE_SIZE = 20
