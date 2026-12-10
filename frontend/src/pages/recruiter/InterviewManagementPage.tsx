import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button, EmptyState, Field, PageHeader, Spinner, StatusBadge, Table, Td, formatDate, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { api, getErrorMessage } from '../../services/api'
import { applicationPath, label, type StaffInterview } from '../../types/staff'
import { LoadError } from './staffUi'

const RECOMMENDATIONS = ['strong_yes', 'yes', 'no', 'strong_no'] as const

function AssessmentForm({ iv, onSaved, onClose }: { iv: StaffInterview; onSaved: () => void; onClose: () => void }) {
  const [status, setStatus] = useState<'completed' | 'cancelled'>('completed')
  const [rating, setRating] = useState(iv.rating != null ? String(iv.rating) : '')
  const [recommendation, setRecommendation] = useState(iv.recommendation ?? '')
  const [assessment, setAssessment] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const r = rating === '' ? null : Number(rating)
    if (r !== null && (Number.isNaN(r) || r < 1 || r > 5)) return setError('Rating must be between 1 and 5.')
    if (status === 'completed' && r === null && !recommendation && !assessment.trim()) return setError('Add a rating, recommendation or written assessment for a completed interview.')
    setError(null)
    setPending(true)
    try {
      await api.patch(`/recruiter/interviews/${iv.id}`, {
        status,
        rating: status === 'completed' ? r : null,
        recommendation: status === 'completed' ? recommendation || null : null,
        assessment: assessment.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
      <Field label="Outcome">
        <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as 'completed' | 'cancelled')}>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </Field>
      <Field label="Rating (1–5)">
        <select className={inputClass} value={rating} onChange={(e) => setRating(e.target.value)} disabled={status === 'cancelled'}>
          <option value="">No rating</option>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </Field>
      <Field label="Recommendation">
        <select className={inputClass} value={recommendation} onChange={(e) => setRecommendation(e.target.value)} disabled={status === 'cancelled'}>
          <option value="">None</option>
          {RECOMMENDATIONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}
        </select>
      </Field>
      <div className="sm:col-span-3">
        <Field label={status === 'cancelled' ? 'Reason (optional)' : 'Written assessment'}>
          <textarea className={inputClass} rows={4} maxLength={5000} value={assessment} onChange={(e) => setAssessment(e.target.value)} />
        </Field>
      </div>
      {error && <div className="sm:col-span-3"><LoadError message={error} /></div>}
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" loading={pending}>Save assessment</Button>
        <Button variant="secondary" onClick={onClose} disabled={pending}>Close</Button>
      </div>
    </form>
  )
}

export default function InterviewManagementPage() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi<StaffInterview[]>('/recruiter/interviews')
  const [open, setOpen] = useState<string | null>(null)

  return (
    <>
      <PageHeader title="Interviews" subtitle="Scheduled interviews for your company. Schedule new rounds from a candidate's details page." />
      {loading ? (
        <Spinner />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState title="No interviews yet">Open a shortlisted candidate and use “Schedule an interview”.</EmptyState>
      ) : (
        <Table head={['Candidate', 'Job', 'Round', 'When', 'Status', 'Assessment', '']}>
          {data.map((iv) => (
            <InterviewRow key={iv.id} iv={iv} role={user?.role} open={open === iv.id} onToggle={() => setOpen(open === iv.id ? null : iv.id)} onSaved={() => { setOpen(null); void reload() }} />
          ))}
        </Table>
      )}
    </>
  )
}

function InterviewRow({ iv, role, open, onToggle, onSaved }: { iv: StaffInterview; role?: string; open: boolean; onToggle: () => void; onSaved: () => void }) {
  return (
    <>
      <tr>
        <Td>
          <Link to={applicationPath(role, iv.application_id)} className="font-medium text-indigo-700 underline">{iv.candidate_name}</Link>
        </Td>
        <Td>{iv.job_title}</Td>
        <Td>{iv.round_name}</Td>
        <Td>
          {formatDate(iv.starts_at, true)}
          {iv.location_or_link && <p className="max-w-[16rem] truncate text-xs text-slate-500" title={iv.location_or_link}>{iv.location_or_link}</p>}
        </Td>
        <Td><StatusBadge status={iv.status} /></Td>
        <Td>
          {iv.rating != null ? `${iv.rating}/5` : '—'}
          {iv.recommendation && <p className="text-xs text-slate-500">{label(iv.recommendation)}</p>}
        </Td>
        <Td>
          <button type="button" className="text-sm font-medium text-slate-700 underline" onClick={onToggle} aria-expanded={open}>
            {open ? 'Close' : iv.status === 'scheduled' ? 'Record outcome' : 'Update'}
          </button>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="px-4 py-3">
            <AssessmentForm iv={iv} onSaved={onSaved} onClose={onToggle} />
          </td>
        </tr>
      )}
    </>
  )
}
