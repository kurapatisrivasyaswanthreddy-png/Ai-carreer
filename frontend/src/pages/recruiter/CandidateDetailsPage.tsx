import { ArrowLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Badge, Button, Card, EmptyState, Field, Notice, PageHeader, ScoreBar, Spinner, StatusBadge, formatDate, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { api, getErrorMessage } from '../../services/api'
import type { Application } from '../../types/api'
import { STAFF_TRANSITIONS, label, type CandidateDetails, type ParsedResume } from '../../types/staff'
import { CandidateReviewPanel } from './CandidateReviewPanel'
import { ConfirmDialog, LoadError } from './staffUi'

const ACTION_LABEL: Record<string, string> = {
  under_review: 'Mark under review',
  shortlisted: 'Shortlist',
  interview: 'Move to interview',
  rejected: 'Reject',
}

function ResumeView({ parsed }: { parsed: ParsedResume }) {
  const years = parsed.experience_months != null ? (parsed.experience_months / 12).toFixed(1) : null
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap gap-2">
        {years && <Badge color="blue">{years} years dated experience</Badge>}
        {parsed.highest_education && <Badge color="blue">Highest education: {parsed.highest_education}</Badge>}
      </div>
      {parsed.summary && (
        <section>
          <h3 className="font-medium text-slate-900">Summary</h3>
          <p className="mt-1 whitespace-pre-line text-slate-700">{parsed.summary}</p>
        </section>
      )}
      {!!parsed.skills?.length && (
        <section>
          <h3 className="font-medium text-slate-900">Skills ({parsed.skills.length})</h3>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {parsed.skills.map((s) => (
              <li key={s.name} title={s.evidence ? `Evidence: ${s.evidence}` : undefined}>
                <Badge>{s.name}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!parsed.experience?.length && (
        <section>
          <h3 className="font-medium text-slate-900">Experience</h3>
          <ul className="mt-1 space-y-2">
            {parsed.experience.map((e, i) => (
              <li key={i}>
                <p className="font-medium text-slate-800">{e.title_line}</p>
                {e.dates && <p className="text-xs text-slate-500">{e.dates}</p>}
                {e.bullets.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-slate-700">
                    {e.bullets.map((b, j) => <li key={j}>{b}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!parsed.education?.length && (
        <section>
          <h3 className="font-medium text-slate-900">Education</h3>
          <ul className="mt-1 list-disc pl-5 text-slate-700">
            {parsed.education.map((e, i) => <li key={i}>{e.text}</li>)}
          </ul>
        </section>
      )}
      {!!parsed.projects?.length && (
        <section>
          <h3 className="font-medium text-slate-900">Projects</h3>
          <ul className="mt-1 space-y-1 text-slate-700">
            {parsed.projects.map((p, i) => <li key={i} className="whitespace-pre-line">{p}</li>)}
          </ul>
        </section>
      )}
      {!!parsed.certifications?.length && (
        <section>
          <h3 className="font-medium text-slate-900">Certifications</h3>
          <ul className="mt-1 list-disc pl-5 text-slate-700">
            {parsed.certifications.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </section>
      )}
      <p className="text-xs text-slate-500">Contact details are withheld here and shared through HR channels only.</p>
    </div>
  )
}

function ScheduleInterview({ applicationId, onDone }: { applicationId: string; onDone: () => void }) {
  const [round, setRound] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [duration, setDuration] = useState('45')
  const [where, setWhere] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (round.trim().length < 2) return setError('Round name must be at least 2 characters.')
    if (!startsAt) return setError('Pick a start date and time.')
    const start = new Date(startsAt)
    if (Number.isNaN(start.getTime()) || start <= new Date()) return setError('The interview must be scheduled in the future.')
    const mins = Number(duration)
    if (!Number.isInteger(mins) || mins < 15 || mins > 480) return setError('Duration must be between 15 and 480 minutes.')
    setError(null)
    setPending(true)
    try {
      await api.post('/recruiter/interviews', {
        application_id: applicationId,
        round_name: round.trim(),
        starts_at: start.toISOString(),
        duration_minutes: mins,
        location_or_link: where.trim() || null,
      })
      setRound('')
      setStartsAt('')
      setWhere('')
      onDone()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
      <p className="text-sm font-medium text-slate-900 sm:col-span-2">Schedule an interview</p>
      <Field label="Round name">
        <input className={inputClass} value={round} maxLength={120} onChange={(e) => setRound(e.target.value)} placeholder="e.g. Technical round 1" />
      </Field>
      <Field label="Starts at (your local time)">
        <input className={inputClass} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
      </Field>
      <Field label="Duration (minutes)">
        <input className={inputClass} type="number" min={15} max={480} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} />
      </Field>
      <Field label="Location or meeting link">
        <input className={inputClass} value={where} maxLength={500} onChange={(e) => setWhere(e.target.value)} />
      </Field>
      {error && <div className="sm:col-span-2"><LoadError message={error} /></div>}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>Schedule interview</Button>
        <p className="mt-1 text-xs text-slate-500">The candidate is notified and the application moves to “interview”.</p>
      </div>
    </form>
  )
}

function NotesEditor({ applicationId, initial, onSaved }: { applicationId: string; initial: string; onSaved: () => void }) {
  const [notes, setNotes] = useState(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const save = async () => {
    setPending(true)
    setError(null)
    setSaved(false)
    try {
      await api.patch(`/applications/${applicationId}`, { recruiter_notes: notes })
      setSaved(true)
      onSaved()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor="recruiter-notes" className="sr-only">Recruiter notes</label>
      <textarea id="recruiter-notes" className={inputClass} rows={5} maxLength={5000} value={notes} onChange={(e) => { setNotes(e.target.value); setSaved(false) }} />
      <div className="flex items-center gap-3">
        <Button variant="secondary" onClick={save} loading={pending} disabled={notes === initial}>Save notes</Button>
        {saved && <span className="text-sm text-emerald-700" role="status">Saved.</span>}
        <span className="ml-auto text-xs text-slate-500">{notes.length} / 5000 · visible to staff only</span>
      </div>
      {error && <LoadError message={error} />}
    </div>
  )
}

export default function CandidateDetailsPage() {
  const { applicationId = '' } = useParams()
  const { user } = useAuth()
  const details = useApi<CandidateDetails>(`/recruiter/applications/${applicationId}/candidate`)
  const app = useApi<Application>(`/applications/${applicationId}`)
  const [target, setTarget] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const backTo = user?.role === 'hr' ? '/hr/candidates' : '/recruiter/applicants'
  const reloadAll = () => {
    void details.reload()
    void app.reload()
  }

  const changeStatus = async (to: string, note: string) => {
    setPending(true)
    setActionError(null)
    try {
      await api.patch(`/applications/${applicationId}`, { status: to, note: note || null })
      setTarget(null)
      reloadAll()
    } catch (err) {
      setActionError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  const back = (
    <Link to={backTo} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden /> Back to list
    </Link>
  )

  if (details.loading || app.loading) return <>{back}<Spinner /></>
  if (details.error || app.error) return <>{back}<LoadError message={(details.error || app.error) as string} onRetry={reloadAll} /></>
  if (!details.data || !app.data) return back

  const d = details.data
  const a = app.data
  const status = a.status
  const allowed = STAFF_TRANSITIONS[status] ?? []
  const canSchedule = ['shortlisted', 'under_review', 'interview'].includes(status)

  return (
    <>
      {back}
      <PageHeader
        title={d.candidate.full_name}
        subtitle={<>Application for <span className="font-medium">{a.job?.title ?? 'a job'}</span> · applied {formatDate(a.applied_at)}</>}
        actions={<StatusBadge status={status} />}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Status">
            {allowed.length ? (
              <div className="flex flex-wrap gap-2">
                {allowed.map((to) => (
                  <Button key={to} variant={to === 'rejected' ? 'danger' : 'secondary'} disabled={pending} onClick={() => { setActionError(null); setTarget(to) }}>
                    {ACTION_LABEL[to] ?? label(to)}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-600">No further status changes are available to staff at “{label(status)}”. Offer statuses are set only by the HR offer workflow.</p>
            )}
            {actionError && !target && <div className="mt-3"><LoadError message={actionError} /></div>}
            {user?.role === 'hr' && ['shortlisted', 'interview'].includes(status) && (
              <div className="mt-4">
                <Notice>
                  The official hiring decision is made in{' '}
                  <Link to="/hr/selections" className="font-medium underline">Selection approval</Link>.
                </Notice>
              </div>
            )}
          </Card>

          <Card title="Resume">
            {!d.resume ? (
              <EmptyState title="No resume attached to this application" />
            ) : (
              <div className="space-y-4">
                <ScoreBar label="Resume quality score" value={d.resume.quality_score} />
                {d.resume.parsed ? <ResumeView parsed={d.resume.parsed} /> : <p className="text-sm text-slate-500">This resume has not been analysed yet.</p>}
              </div>
            )}
          </Card>

          <CandidateReviewPanel jobId={a.job_id} applicationId={a.id} />
        </div>

        <div className="space-y-6">
          <Card title="Recruiter notes">
            <NotesEditor key={d.application.recruiter_notes ?? ''} applicationId={a.id} initial={d.application.recruiter_notes ?? ''} onSaved={() => void details.reload()} />
          </Card>

          <Card title="Interviews">
            {d.interviews.length === 0 ? (
              <p className="text-sm text-slate-500">No interviews yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {d.interviews.map((iv) => (
                  <li key={iv.id} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">{iv.round_name}</span>
                      <StatusBadge status={iv.status} />
                    </div>
                    {iv.schedules.map((s, i) => (
                      <p key={i} className="text-xs text-slate-600">
                        {formatDate(s.starts_at, true)} · {s.duration_minutes} min{s.location_or_link ? ` · ${s.location_or_link}` : ''}
                      </p>
                    ))}
                    {(iv.rating != null || iv.recommendation) && (
                      <p className="mt-1 text-xs text-slate-700">
                        {iv.rating != null && `Rating ${iv.rating}/5`}{iv.rating != null && iv.recommendation ? ' · ' : ''}{iv.recommendation && label(iv.recommendation)}
                      </p>
                    )}
                    {iv.assessment && <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{iv.assessment}</p>}
                  </li>
                ))}
              </ul>
            )}
            {canSchedule ? (
              <ScheduleInterview applicationId={a.id} onDone={reloadAll} />
            ) : (
              <p className="mt-3 text-xs text-slate-500">Interviews can be scheduled once the candidate is under review or shortlisted.</p>
            )}
          </Card>

          <Card title="History">
            {!a.history?.length ? (
              <p className="text-sm text-slate-500">No history recorded.</p>
            ) : (
              <ol className="space-y-2 border-l border-slate-200 pl-4 text-sm">
                {a.history.map((h, i) => (
                  <li key={i}>
                    <p className="text-slate-800">
                      {h.from ? `${label(h.from)} → ` : ''}<span className="font-medium">{label(h.to)}</span>
                    </p>
                    <p className="text-xs text-slate-500">{formatDate(h.at, true)}</p>
                    {h.note && <p className="text-xs text-slate-600">{h.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={target !== null}
        title={target === 'rejected' ? `Reject ${d.candidate.full_name}?` : `${ACTION_LABEL[target ?? ''] ?? 'Change status'}?`}
        confirmLabel={target === 'rejected' ? 'Reject application' : 'Confirm'}
        variant={target === 'rejected' ? 'danger' : 'primary'}
        noteLabel={target === 'rejected' ? 'Reason for rejection' : 'Note (optional)'}
        noteRequired={target === 'rejected'}
        noteMinLength={target === 'rejected' ? 5 : 0}
        pending={pending}
        error={actionError}
        onCancel={() => setTarget(null)}
        onConfirm={(note) => target && void changeStatus(target, note)}
      >
        {target === 'rejected'
          ? 'Rejection is final and the candidate is notified. This is a human decision; the AI review does not reject candidates.'
          : `The application will move from “${label(status)}” to “${label(target ?? '')}” and the candidate will be notified.`}
      </ConfirmDialog>
    </>
  )
}
