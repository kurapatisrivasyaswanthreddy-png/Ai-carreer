import { Bookmark, BookmarkCheck, ExternalLink, Send } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Badge, Button, Card, ErrorAlert, Field, Notice, PageHeader, ScoreBar, Spinner, formatDate, formatMoney, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { Application, Job } from '../../types/api'
import { Chips, JobProvenance } from './AgentMeta'
import { MatchExplanationView } from './MatchExplanationView'

export default function JobDetailsPage() {
  const { jobId = '' } = useParams()
  const job = useApi<Job>(`/jobs/${jobId}`)
  const [cover, setCover] = useState('')
  const [created, setCreated] = useState<Application | null>(null)

  const apply = useAction(async (saveOnly: boolean) =>
    (await api.post<Application>('/applications', { job_id: jobId, cover_letter: saveOnly ? null : cover.trim() || null, save_only: saveOnly })).data)
  const save = useAction(async (saved: boolean) => {
    if (saved) await api.delete(`/jobs/${jobId}/save`)
    else await api.post(`/jobs/${jobId}/save`)
    return !saved
  })

  if (job.loading && !job.data) return <Spinner label="Loading job" />
  if (job.error || !job.data) return <ErrorAlert message={job.error ?? 'Job not found.'} onRetry={job.reload} />
  const j = job.data
  const isOpen = j.status === 'open'
  const salary = j.salary_min == null && j.salary_max == null ? 'Not published'
    : j.salary_min != null && j.salary_max != null ? `${formatMoney(j.salary_min, j.salary_currency)} – ${formatMoney(j.salary_max, j.salary_currency)}`
      : formatMoney(j.salary_min ?? j.salary_max, j.salary_currency)

  return (
    <div className="space-y-6">
      <PageHeader
        title={j.title}
        subtitle={<>{j.company_name}{j.location && ` · ${j.location}`}{j.is_remote && ' · Remote'}</>}
        actions={
          <Button variant="secondary" loading={save.pending} onClick={async () => { const s = await save.run(!!j.saved); if (s !== undefined) job.setData({ ...j, saved: s }) }}>
            {j.saved ? <BookmarkCheck className="size-4" aria-hidden /> : <Bookmark className="size-4" aria-hidden />} {j.saved ? 'Saved' : 'Save job'}
          </Button>
        }
      />
      <p><Link to="/candidate/jobs" className="text-sm text-indigo-600 hover:underline">← Back to jobs</Link></p>
      {save.error && <ErrorAlert message={save.error} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Description">
            <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{j.description}</div>
          </Card>
          <Card title="Skills">
            <div className="space-y-3 text-sm">
              <div><p className="mb-1 font-medium">Required</p><Chips items={j.required_skills} color="blue" empty="None listed" /></div>
              <div><p className="mb-1 font-medium">Preferred</p><Chips items={j.preferred_skills} empty="None listed" /></div>
              <div><p className="mb-1 font-medium">Critical</p><Chips items={j.critical_skills} color="red" empty="None marked critical" /></div>
            </div>
          </Card>
          <Card title="Your compatibility">
            {j.match ? (
              <div className="space-y-3">
                <ScoreBar label="Final score" value={j.match.final_score} />
                <MatchExplanationView explanation={j.match.explanation} />
              </div>
            ) : (
              <Notice>No match computed for this job yet. <Link to="/candidate/matching" className="underline">Run job matching</Link> to see an explained score.</Notice>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Details">
            <dl className="space-y-2 text-sm">
              <div><dt className="text-slate-500">Status</dt><dd><Badge color={isOpen ? 'green' : 'gray'}>{j.status}</Badge></dd></div>
              <div><dt className="text-slate-500">Verification &amp; source</dt><dd><JobProvenance status={j.verification_status} source={j.source} sourceUrl={j.source_url} /></dd></div>
              <div><dt className="text-slate-500">Employment type</dt><dd>{j.employment_type.replace('_', ' ')}</dd></div>
              <div><dt className="text-slate-500">Experience</dt><dd>{j.experience_min}{j.experience_max != null ? `–${j.experience_max}` : '+'} years</dd></div>
              <div><dt className="text-slate-500">Salary</dt><dd>{salary}</dd></div>
              <div><dt className="text-slate-500">Application deadline</dt><dd>{formatDate(j.application_deadline)}</dd></div>
              <div><dt className="text-slate-500">Published</dt><dd>{formatDate(j.published_at)}</dd></div>
            </dl>
            {(j.source_url || j.application_url) && (
              <div className="mt-4 space-y-1 text-sm">
                {j.source_url && <a href={j.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">Original listing <ExternalLink className="size-3" aria-hidden /></a>}
                {j.application_url && <a href={j.application_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-indigo-600 hover:underline">External application page <ExternalLink className="size-3" aria-hidden /></a>}
              </div>
            )}
            {j.verification_status !== 'verified' && <div className="mt-3"><Notice tone="warning">This listing is {j.verification_status}. Check the source before sharing personal data.</Notice></div>}
          </Card>

          <Card title="Apply">
            {created && created.status !== 'saved' ? (
              <div className="space-y-2 text-sm">
                <p className="text-emerald-700">Application submitted.</p>
                <Link to="/candidate/applications" className="text-indigo-600 hover:underline">Open application tracker</Link>
              </div>
            ) : !isOpen ? (
              <Notice tone="warning">This job is not open for applications.</Notice>
            ) : (
              <div className="space-y-3">
                {created?.status === 'saved' && (
                  <p className="text-sm text-emerald-700">
                    Saved to your <Link to="/candidate/applications" className="underline">application tracker</Link>. You can still apply below.
                  </p>
                )}
                <Field label="Cover letter (optional)" hint={`${cover.length}/5000`}>
                  <textarea className={inputClass} rows={6} maxLength={5000} value={cover} onChange={(e) => setCover(e.target.value)} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button loading={apply.pending} onClick={async () => setCreated((await apply.run(false)) ?? null)}><Send className="size-4" aria-hidden /> Apply</Button>
                  {created?.status !== 'saved' && <Button variant="secondary" disabled={apply.pending} onClick={async () => setCreated((await apply.run(true)) ?? null)}>Save for later</Button>}
                </div>
                <p className="text-xs text-slate-500">Your primary resume is attached to the application.</p>
                {apply.error && <ErrorAlert message={apply.error} />}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
