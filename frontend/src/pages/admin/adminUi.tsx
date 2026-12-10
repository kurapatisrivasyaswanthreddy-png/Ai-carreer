/** Small UI helpers shared by the admin pages (and the shared notifications page). */
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Button, cx } from '../../components/ui'

/** Collapsible, pretty-printed JSON. */
export function JsonView({ value, summary = 'Show JSON', open = false }: { value: unknown; summary?: ReactNode; open?: boolean }) {
  if (value === undefined) return null
  return (
    <details open={open} className="group rounded-lg border border-slate-200 bg-slate-50">
      <summary className="cursor-pointer select-none px-3 py-1.5 text-xs font-medium text-slate-700">{summary}</summary>
      <pre className="max-h-96 overflow-auto border-t border-slate-200 p-3 text-xs leading-relaxed text-slate-800">{JSON.stringify(value, null, 2)}</pre>
    </details>
  )
}

/** Labelled list of `{key: count}` values, e.g. jobs by status. Shows an empty note when there are no records. */
export function CountList({ counts, empty = 'No records yet.' }: { counts: Record<string, number> | null | undefined; empty?: string }) {
  const entries = Object.entries(counts ?? {}).sort((a, b) => b[1] - a[1])
  if (entries.length === 0) return <p className="text-sm text-slate-500">{empty}</p>
  const total = entries.reduce((s, [, n]) => s + n, 0)
  return (
    <ul className="space-y-2">
      {entries.map(([k, n]) => (
        <li key={k}>
          <div className="flex justify-between text-sm">
            <span className="capitalize text-slate-700">{k.replace(/_/g, ' ')}</span>
            <span className="font-medium text-slate-900">{n}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
            <div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Offset pagination for list endpoints that do not return a total. */
export function Pager({ offset, limit, count, total, onChange }: { offset: number; limit: number; count: number; total?: number; onChange: (offset: number) => void }) {
  const hasNext = total != null ? offset + limit < total : count >= limit
  if (offset === 0 && !hasNext) return null
  return (
    <nav className="mt-4 flex items-center justify-between text-sm text-slate-600" aria-label="Pagination">
      <span>
        {count === 0 ? 'No results' : `Showing ${offset + 1}–${offset + count}`}
        {total != null && ` of ${total}`}
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))} aria-label="Previous page">
          <ChevronLeft className="size-4" aria-hidden /> Previous
        </Button>
        <Button variant="secondary" disabled={!hasNext} onClick={() => onChange(offset + limit)} aria-label="Next page">
          Next <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
    </nav>
  )
}

/** Right-hand slide-over panel. Closes on Escape or backdrop click. */
export function Drawer({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Details'}>
      <button type="button" className="absolute inset-0 bg-slate-900/30" aria-label="Close panel" onClick={onClose} />
      <div className="relative h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Pass/fail pill for boolean results; `null` means "not evaluated". */
export function PassBadge({ passed, nullLabel = 'not evaluated' }: { passed: boolean | null | undefined; nullLabel?: string }) {
  const cls = passed == null ? 'bg-slate-100 text-slate-600 ring-slate-200' : passed ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-rose-200'
  return <span className={cx('inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', cls)}>{passed == null ? nullLabel : passed ? 'passed' : 'failed'}</span>
}

/** Key/value grid. */
export function KV({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {items.map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-3 border-b border-slate-100 py-1">
          <dt className="text-slate-500">{k}</dt>
          <dd className="text-right font-medium text-slate-800 break-all">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}
