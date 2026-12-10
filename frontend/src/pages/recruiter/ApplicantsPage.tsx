import { Link, useSearchParams } from 'react-router'
import { Card, EmptyState, Field, PageHeader, Spinner, StatusBadge, Table, Td, cx, formatDate, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { STAFF_PIPELINE_ORDER, applicationPath, label, type StaffApplicationList, type StaffJob } from '../../types/staff'
import { CandidateReviewPanel } from './CandidateReviewPanel'
import { LoadError } from './staffUi'

export default function ApplicantsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const jobId = params.get('job_id') ?? ''
  const status = params.get('status_filter') ?? ''

  const jobs = useApi<StaffJob[]>('/recruiter/jobs?limit=100')
  const query = new URLSearchParams({ limit: '100' })
  if (jobId) query.set('job_id', jobId)
  if (status) query.set('status_filter', status)
  const apps = useApi<StaffApplicationList>(`/recruiter/applications?${query.toString()}`)

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const pipeline = apps.data?.pipeline
  const linkFor = (id: string) => applicationPath(user?.role, id)

  return (
    <>
      <PageHeader title={user?.role === 'hr' ? 'Candidates' : 'Applicants'} subtitle="All submitted applications for your company's jobs." />

      {pipeline && (
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Pipeline counts (company-wide)">
          <button
            type="button"
            onClick={() => setFilter('status_filter', '')}
            className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1', !status ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300')}
          >
            All
          </button>
          {STAFF_PIPELINE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setFilter('status_filter', status === s ? '' : s)}
              className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1', status === s ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300')}
            >
              {label(s)} · {pipeline[s] ?? 0}
            </button>
          ))}
        </div>
      )}

      <Card className="mb-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job">
            <select className={inputClass} value={jobId} onChange={(e) => setFilter('job_id', e.target.value)} disabled={jobs.loading}>
              <option value="">All jobs</option>
              {jobs.data?.map((j) => (
                <option key={j.id} value={j.id}>{j.title} ({j.applicant_count})</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className={inputClass} value={status} onChange={(e) => setFilter('status_filter', e.target.value)}>
              <option value="">All statuses</option>
              {STAFF_PIPELINE_ORDER.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </select>
          </Field>
        </div>
        {jobs.error && <div className="mt-3"><LoadError message={jobs.error} onRetry={jobs.reload} /></div>}
      </Card>

      {apps.loading ? (
        <Spinner />
      ) : apps.error ? (
        <LoadError message={apps.error} onRetry={apps.reload} />
      ) : !apps.data?.items.length ? (
        <EmptyState title="No applications match these filters" />
      ) : (
        <Table head={['Candidate', 'Job', 'Status', 'Applied', 'Last activity', '']}>
          {apps.data.items.map((a) => (
            <tr key={a.id}>
              <Td className="font-medium text-slate-900">{a.candidate_name}</Td>
              <Td>{a.job?.title ?? '—'}</Td>
              <Td><StatusBadge status={a.status} /></Td>
              <Td>{formatDate(a.applied_at)}</Td>
              <Td>{formatDate(a.last_activity_at)}</Td>
              <Td>
                <Link to={linkFor(a.id)} className="text-sm font-medium text-indigo-700 underline">
                  View details<span className="sr-only"> for {a.candidate_name}</span>
                </Link>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {apps.data && apps.data.items.length === 100 && <p className="mt-2 text-xs text-slate-500">Showing the 100 most recently updated applications. Narrow the filters to see others.</p>}

      {jobId && (
        <div className="mt-6">
          <CandidateReviewPanel key={jobId} jobId={jobId} linkFor={linkFor} />
        </div>
      )}
    </>
  )
}
