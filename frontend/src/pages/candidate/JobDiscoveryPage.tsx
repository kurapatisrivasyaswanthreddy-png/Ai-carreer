import { Bookmark, BookmarkCheck, MapPin, Search, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, PageHeader, Spinner, cx, formatDate, formatMoney, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse, Job } from '../../types/api'
import type { DiscoveryResult, JobList } from '../../types/candidate'
import { AgentMeta, AgentWorking, Chips, JobProvenance } from './AgentMeta'

const PAGE = 20
const EMPLOYMENT = ['full_time', 'part_time', 'contract', 'internship', 'temporary']

interface Filters {
  q: string
  location: string
  remote: '' | 'true' | 'false'
  employment_type: string
  skill: string
  min_salary: string
  max_experience: string
}
const EMPTY: Filters = { q: '', location: '', remote: '', employment_type: '', skill: '', min_salary: '', max_experience: '' }

function buildQuery(f: Filters, offset: number): string {
  const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) })
  for (const [k, v] of Object.entries(f)) if (v.trim()) p.set(k, v.trim())
  return `/jobs?${p.toString()}`
}

function salary(j: Job): string {
  if (j.salary_min == null && j.salary_max == null) return 'Salary not published'
  if (j.salary_min != null && j.salary_max != null) return `${formatMoney(j.salary_min, j.salary_currency)} – ${formatMoney(j.salary_max, j.salary_currency)}`
  return formatMoney(j.salary_min ?? j.salary_max, j.salary_currency)
}

function JobCard({ job, onToggleSave, saving }: { job: Job; onToggleSave: (j: Job) => void; saving: boolean }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/candidate/jobs/${job.id}`} className="font-semibold text-slate-900 hover:text-indigo-600">{job.title}</Link>
          <p className="text-sm text-slate-600">
            {job.company_name}
            {job.location && <> · <MapPin className="inline size-3" aria-hidden /> {job.location}</>}
            {job.is_remote && <> · <Badge color="blue">remote</Badge></>}
          </p>
        </div>
        <Button variant="ghost" aria-label={job.saved ? 'Remove from saved' : 'Save job'} loading={saving} onClick={() => onToggleSave(job)}>
          {job.saved ? <BookmarkCheck className="size-4 text-indigo-600" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
          <span className="sr-only sm:not-sr-only">{job.saved ? 'Saved' : 'Save'}</span>
        </Button>
      </div>
      <div className="mt-2"><JobProvenance status={job.verification_status} source={job.source} sourceUrl={job.source_url} /></div>
      <p className="mt-2 text-xs text-slate-500">
        {job.employment_type.replace('_', ' ')} · {job.experience_min}{job.experience_max != null ? `–${job.experience_max}` : '+'} yrs · {salary(job)}
        {job.application_deadline && <> · apply by {formatDate(job.application_deadline)}</>}
      </p>
      {job.description_preview && <p className="mt-2 line-clamp-2 text-sm text-slate-700">{job.description_preview}</p>}
      <div className="mt-2"><Chips items={job.required_skills.slice(0, 10)} empty="No structured skills listed" /></div>
    </li>
  )
}

export default function JobDiscoveryPage() {
  const [tab, setTab] = useState<'browse' | 'saved'>('browse')
  const [draft, setDraft] = useState<Filters>(EMPTY)
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [offset, setOffset] = useState(0)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [discovery, setDiscovery] = useState<AgentResponse<DiscoveryResult> | null>(null)

  const jobs = useApi<JobList>(tab === 'browse' ? buildQuery(filters, offset) : null)
  const saved = useApi<Job[]>(tab === 'saved' ? '/jobs/saved' : null)

  const toggle = useAction(async (j: Job) => {
    if (j.saved) await api.delete(`/jobs/${j.id}/save`)
    else await api.post(`/jobs/${j.id}/save`)
    return !j.saved
  })

  const onToggle = async (j: Job) => {
    setSavingId(j.id)
    const now = await toggle.run(j)
    setSavingId(null)
    if (now === undefined) return
    if (tab === 'browse' && jobs.data) jobs.setData({ ...jobs.data, items: jobs.data.items.map((x) => (x.id === j.id ? { ...x, saved: now } : x)) })
    if (tab === 'saved') void saved.reload()
  }

  const discover = useAction(async () => {
    const params: Record<string, string> = {}
    if (draft.q.trim()) params.q = draft.q.trim()
    if (draft.location.trim()) params.location = draft.location.trim()
    if (draft.remote) params.remote = draft.remote
    return (await api.post<AgentResponse<DiscoveryResult>>('/jobs/discover', null, { params })).data
  })

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    setOffset(0)
    setFilters(draft)
    setTab('browse')
  }

  const set = (k: keyof Filters) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }))

  return (
    <div className="space-y-6">
      <PageHeader title="Job discovery" subtitle="Jobs come from recruiters on this platform or imported public sources. Nothing is fabricated." />

      <Card>
        <form onSubmit={onSearch} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Keywords"><input className={inputClass} value={draft.q} onChange={set('q')} placeholder="Title or description" /></Field>
          <Field label="Location"><input className={inputClass} value={draft.location} onChange={set('location')} /></Field>
          <Field label="Remote">
            <select className={inputClass} value={draft.remote} onChange={set('remote')}>
              <option value="">Any</option><option value="true">Remote only</option><option value="false">On-site only</option>
            </select>
          </Field>
          <Field label="Employment type">
            <select className={inputClass} value={draft.employment_type} onChange={set('employment_type')}>
              <option value="">Any</option>
              {EMPLOYMENT.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label="Skill"><input className={inputClass} value={draft.skill} onChange={set('skill')} placeholder="e.g. Python" /></Field>
          <Field label="Minimum salary"><input type="number" min={0} className={inputClass} value={draft.min_salary} onChange={set('min_salary')} /></Field>
          <Field label="Max experience required (years)"><input type="number" min={0} step={0.5} className={inputClass} value={draft.max_experience} onChange={set('max_experience')} /></Field>
          <div className="flex items-end gap-2">
            <Button type="submit"><Search className="size-4" aria-hidden /> Search</Button>
            <Button variant="secondary" onClick={() => { setDraft(EMPTY); setFilters(EMPTY); setOffset(0) }}>Reset</Button>
          </div>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <Button variant="secondary" loading={discover.pending} onClick={async () => setDiscovery((await discover.run()) ?? null)}>
            <Sparkles className="size-4" aria-hidden /> AI discover
          </Button>
          <span className="text-xs text-slate-500">Ranks open jobs by similarity to your resume using the keywords, location and remote filters above.</span>
        </div>
        <div className="mt-3 space-y-3">
          {discover.pending && <AgentWorking label="The Job Discovery agent is searching…" />}
          {discover.error && <ErrorAlert message={discover.error} />}
        </div>
      </Card>

      {discovery && (
        <Card title={`AI discovery results (${discovery.result.jobs.length})`} actions={<Button variant="ghost" onClick={() => setDiscovery(null)}>Close</Button>}>
          <p className="mb-3 text-xs text-slate-500">
            Strategy: {discovery.result.strategy} · {discovery.result.total_open} open jobs matched filters · {discovery.result.expired_closed} expired listings closed
          </p>
          <AgentMeta response={discovery} />
          {discovery.result.jobs.length === 0 ? (
            <div className="mt-3"><EmptyState title="No jobs found" /></div>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {discovery.result.jobs.map((j) => (
                <li key={j.job_id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link to={`/candidate/jobs/${j.job_id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                      {j.title} <span className="font-normal text-slate-500">· {j.company}{j.location && ` · ${j.location}`}{j.is_remote && ' · remote'}</span>
                    </Link>
                    {j.similarity != null && <span className="text-xs text-slate-500">similarity {j.similarity.toFixed(3)}</span>}
                  </div>
                  <div className="mt-1"><JobProvenance status={j.verification_status} source={j.source} sourceUrl={j.source_url} /></div>
                  {j.flags.length > 0 && <div className="mt-1"><Chips items={j.flags} color="amber" /></div>}
                  {j.deadline && <p className="mt-1 text-xs text-slate-500">Deadline {formatDate(j.deadline)}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <div className="flex gap-2 border-b border-slate-200" role="tablist">
        {(['browse', 'saved'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)}
            className={cx('-mb-px border-b-2 px-3 py-2 text-sm font-medium', tab === t ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900')}>
            {t === 'browse' ? 'All jobs' : 'Saved jobs'}
          </button>
        ))}
      </div>
      {toggle.error && <ErrorAlert message={toggle.error} />}

      {tab === 'browse' ? (
        jobs.loading && !jobs.data ? <Spinner label="Loading jobs" /> : jobs.error ? <ErrorAlert message={jobs.error} onRetry={jobs.reload} /> : !jobs.data?.items.length ? (
          <EmptyState title="No jobs match these filters">Try removing a filter.</EmptyState>
        ) : (
          <>
            <p className="text-sm text-slate-600">{jobs.data.total} jobs · showing {offset + 1}–{offset + jobs.data.items.length}</p>
            <ul className="space-y-3">{jobs.data.items.map((j) => <JobCard key={j.id} job={j} onToggleSave={onToggle} saving={savingId === j.id} />)}</ul>
            <div className="flex justify-between">
              <Button variant="secondary" disabled={offset === 0 || jobs.loading} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</Button>
              <Button variant="secondary" disabled={offset + PAGE >= jobs.data.total || jobs.loading} onClick={() => setOffset(offset + PAGE)}>Next</Button>
            </div>
          </>
        )
      ) : saved.loading && !saved.data ? <Spinner label="Loading saved jobs" /> : saved.error ? <ErrorAlert message={saved.error} onRetry={saved.reload} /> : !saved.data?.length ? (
        <EmptyState title="No saved jobs">Use the bookmark button on a job to save it for later.</EmptyState>
      ) : (
        <ul className="space-y-3">{saved.data.map((j) => <JobCard key={j.id} job={j} onToggleSave={onToggle} saving={savingId === j.id} />)}</ul>
      )}
    </div>
  )
}
