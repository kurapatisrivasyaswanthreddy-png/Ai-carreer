/** Small components shared by the recruiter and HR pages. */
import { X } from 'lucide-react'
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, EmptyState, ErrorAlert, inputClass } from '../../components/ui'
import { label, type Counts } from '../../types/staff'

/** ErrorAlert that also points to company setup when the backend says the company is missing. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const needsCompany = /company/i.test(message) && /(set up|not linked)/i.test(message)
  return (
    <div className="space-y-2">
      <ErrorAlert message={message} onRetry={onRetry} />
      {needsCompany && (
        <p className="text-sm text-slate-600">
          <Link to="/recruiter/company" className="font-medium text-indigo-700 underline">
            Set up your company profile
          </Link>{' '}
          to use this page.
        </p>
      )}
    </div>
  )
}

/** Modal confirmation for destructive or official actions. Optionally asks for a (required) note. */
interface ConfirmDialogProps {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel?: string
  variant?: 'primary' | 'danger'
  noteLabel?: string
  noteRequired?: boolean
  noteMinLength?: number
  pending?: boolean
  error?: string | null
  onConfirm: (note: string) => void
  onCancel: () => void
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  // Mount the body only while open so the note resets every time the dialog opens.
  return props.open ? <DialogBody {...props} /> : null
}

function DialogBody({
  title,
  children,
  confirmLabel = 'Confirm',
  variant = 'primary',
  noteLabel,
  noteRequired = false,
  noteMinLength = 0,
  pending = false,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [note, setNote] = useState('')
  const titleId = useId()
  const noteId = useId()
  const trimmed = note.trim()
  const noteOk = !noteLabel || ((!noteRequired || trimmed.length > 0) && trimmed.length >= noteMinLength)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !pending) onCancel()
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <h2 id={titleId} className="text-lg font-semibold text-slate-900">
          {title}
        </h2>
        {children && <div className="mt-2 text-sm text-slate-700">{children}</div>}
        {noteLabel && (
          <div className="mt-4">
            <label htmlFor={noteId} className="text-sm font-medium text-slate-700">
              {noteLabel}
              {noteRequired && ' (required)'}
            </label>
            <textarea id={noteId} className={`${inputClass} mt-1`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            {noteMinLength > 0 && <p className="mt-1 text-xs text-slate-500">At least {noteMinLength} characters.</p>}
          </div>
        )}
        {error && <div className="mt-3"><ErrorAlert message={error} /></div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={pending} autoFocus>
            Cancel
          </Button>
          <Button variant={variant} loading={pending} disabled={!noteOk} onClick={() => onConfirm(trimmed)}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Free-text tag input: Enter or comma adds a tag. */
export function TagInput({ id, value, onChange, max = 40, placeholder }: { id: string; value: string[]; onChange: (v: string[]) => void; max?: number; placeholder?: string }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const parts = draft.split(',').map((s) => s.trim()).filter(Boolean)
    if (!parts.length) return
    const next = [...value]
    for (const p of parts) if (!next.some((v) => v.toLowerCase() === p.toLowerCase()) && next.length < max) next.push(p)
    onChange(next)
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1))
    }
  }
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800 ring-1 ring-indigo-200">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((v) => v !== t))} className="rounded-full hover:bg-indigo-100">
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <input
        id={id}
        className={`${inputClass} mt-1`}
        value={draft}
        placeholder={placeholder ?? 'Type a skill and press Enter'}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={add}
        disabled={value.length >= max}
      />
      <p className="mt-1 text-xs text-slate-500">
        {value.length} / {max}
      </p>
    </div>
  )
}

/** Bar chart for a status → count map. Renders an empty state when every count is zero. */
export function CountsChart({ counts, order, height = 240, emptyText = 'No data yet.' }: { counts: Counts | undefined; order?: readonly string[]; height?: number; emptyText?: string }) {
  const keys = order ? order.filter((k) => k in (counts ?? {})).concat(Object.keys(counts ?? {}).filter((k) => !order.includes(k))) : Object.keys(counts ?? {})
  const data = keys.map((k) => ({ name: label(k), count: counts?.[k] ?? 0 }))
  if (!data.some((d) => d.count > 0)) return <EmptyState title={emptyText} />
  return (
    <div style={{ height }} role="img" aria-label={data.map((d) => `${d.name}: ${d.count}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={50} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Compact "key: count" list. */
export function CountList({ counts, order }: { counts: Counts | undefined; order?: readonly string[] }) {
  const keys = order ? order.filter((k) => k in (counts ?? {})).concat(Object.keys(counts ?? {}).filter((k) => !order.includes(k))) : Object.keys(counts ?? {})
  if (!keys.length) return <p className="text-sm text-slate-500">None recorded.</p>
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
      {keys.map((k) => (
        <div key={k} className="flex justify-between border-b border-slate-100 py-1">
          <dt className="text-slate-600">{label(k)}</dt>
          <dd className="font-medium text-slate-900">{counts?.[k] ?? 0}</dd>
        </div>
      ))}
    </dl>
  )
}
