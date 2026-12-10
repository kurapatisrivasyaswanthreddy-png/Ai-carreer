/** Format a 0..1 ratio as a percentage; null stays a dash (never invent a number). */
export function pct(ratio: number | null | undefined, digits = 0): string {
  if (ratio == null) return '—'
  return `${(ratio * 100).toFixed(digits)}%`
}

export function humanize(s: string): string {
  return s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

/** ISO date → yyyy-mm-dd for <input type="date">. */
export function toDateInput(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : ''
}

/** True when the given yyyy-mm-dd day has fully passed in local time. */
export function isPastDay(day: string): boolean {
  return new Date(`${day.slice(0, 10)}T23:59:59`) < new Date()
}
