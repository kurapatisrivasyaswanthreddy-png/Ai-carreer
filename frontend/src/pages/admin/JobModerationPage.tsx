import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, EmptyState, ErrorAlert, Field, inputClass, Notice, PageHeader, Spinner, StatCard, StatusBadge, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { ImportReport, ModerationJob } from '../../types/admin'
import { Pager } from './adminUi'
import { PAGE_SIZE, qs } from './format'

type Action = 'verify' | 'flag' | 'remove' | 'restore'

function ImportPanel({ onImported }: { onImported: () => void }) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(30)
  const [report, setReport] = useState<ImportReport | null>(null)
  const imp = useAction(async () => {
    const { data } = await api.post<ImportReport>('/admin/jobs/import', { source: 'remotive', search: search.trim() || null, limit })
    setReport(data)
    onImported()
  })
  return (
    <Card title="Import listings from Remotive">
      <Notice>
        Imported listings are real postings fetched from the Remotive public API. Each keeps its source and a link back to the original
        posting; the platform never fabricates job listings. Duplicates and listings already imported are skipped.
      </Notice>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void imp.run() }}>
        <Field label="Search term (optional)">
          <input className={inputClass} value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. python" />
        </Field>
        <Field label="Maximum listings">
          <input type="number" min={1} max={100} className={inputClass} value={limit} onChange={(e) => setLimit(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} />
        </Field>
        <Button type="submit" loading={imp.pending}>Import</Button>
      </form>
      {imp.error && <div className="mt-3"><ErrorAlert message={imp.error} /></div>}
      {report && (
        <div className="mt-4 grid gap-3 sm:grid-cols-4" role="status">
          <StatCard label="Fetched" value={report.fetched} />
          <StatCard label="Created" value={report.created} />
          <StatCard label="Skipped duplicates" value={report.skipped_duplicates} />
          <StatCard label="Already imported" value={report.skipped_existing} />
        </div>
      )}
    </Card>
  )
}

function JobCard({ job, onDone }: { job: ModerationJob; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const act = useAction(async (action: Action) => {
    await api.post(`/admin/jobs/${job.id}/moderate`, { action, reason: reason.trim() || null })
    setReason('')
    onDone()
  })
  const run = (action: Action) => {
    if ((action === 'remove' || action === 'flag') && !window.confirm(`${action === 'remove' ? 'Remove' : 'Flag'} "${job.title}"?`)) return
    void act.run(action)
  }
  const removed = job.status === 'removed'
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">{job.title}</h3>
          <p className="text-sm text-slate-600">
            {job.company_name} · {job.is_remote ? 'Remote' : job.location ?? 'Location not stated'} · source: {job.source} · published {formatDate(job.published_at)}
          </p>
          {job.source_url && (
            <a href={job.source_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline">
              Original posting <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
        </div>
        <div className="flex gap-2">
          <StatusBadge status={job.verification_status} />
          <StatusBadge status={job.status} />
        </div>
      </div>
      {job.description_preview && <p className="mt-3 text-sm text-slate-700">{job.description_preview}…</p>}
      <div className="mt-3">
        {job.fairness_findings.length === 0 ? (
          <p className="text-xs text-slate-500">No potentially biased language detected by the fairness scan.</p>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">Fairness scan: {job.fairness_findings.length} potential issue(s)</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {job.fairness_findings.map((f, i) => (
                <li key={i}>
                  <span className="font-medium">{f.category.replace(/_/g, ' ')}</span>: “{f.match}” in “…{f.context}…”
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1">
          <Field label="Reason (recorded in the audit log)">
            <input className={inputClass} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <Button variant="secondary" disabled={act.pending || job.verification_status === 'verified'} onClick={() => run('verify')}>Verify</Button>
        <Button variant="secondary" disabled={act.pending || job.verification_status === 'flagged'} onClick={() => run('flag')}>Flag</Button>
        {removed ? (
          <Button variant="secondary" disabled={act.pending} onClick={() => run('restore')}>Restore</Button>
        ) : (
          <Button variant="danger" disabled={act.pending} onClick={() => run('remove')}>Remove</Button>
        )}
      </div>
      {act.error && <div className="mt-3"><ErrorAlert message={act.error} /></div>}
    </article>
  )
}

export default function JobModerationPage() {
  const [verification, setVerification] = useState('')
  const [offset, setOffset] = useState(0)
  const jobs = useApi<ModerationJob[]>(`/admin/jobs${qs({ verification, limit: PAGE_SIZE, offset })}`)
  return (
    <>
      <PageHeader title="Job moderation" subtitle="Review listings, act on fairness findings and import verified external postings." />
      <div className="space-y-6">
        <ImportPanel onImported={() => void jobs.reload()} />
        <Card
          title="Moderation queue"
          actions={
            <label className="flex items-center gap-2 text-sm">
              <span className="text-slate-600">Verification</span>
              <select className={inputClass} value={verification} onChange={(e) => { setVerification(e.target.value); setOffset(0) }}>
                <option value="">All</option>
                <option value="unverified">Unverified</option>
                <option value="flagged">Flagged</option>
                <option value="verified">Verified</option>
              </select>
            </label>
          }
        >
          {jobs.loading && !jobs.data && <Spinner />}
          {jobs.error && <ErrorAlert message={jobs.error} onRetry={jobs.reload} />}
          {jobs.data && jobs.data.length === 0 && <EmptyState title="No jobs in this queue" />}
          <div className="space-y-4">
            {jobs.data?.map((j) => <JobCard key={j.id} job={j} onDone={() => void jobs.reload()} />)}
          </div>
          {jobs.data && <Pager offset={offset} limit={PAGE_SIZE} count={jobs.data.length} onChange={setOffset} />}
        </Card>
      </div>
    </>
  )
}
