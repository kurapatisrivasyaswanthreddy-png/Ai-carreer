import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, Field, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatMoney, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api, getErrorMessage } from '../../services/api'
import type { Job } from '../../types/api'
import { formatDay, type JobCreateResult, type StaffJob } from '../../types/staff'
import { LoadError, TagInput } from './staffUi'

const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'internship', 'temporary'] as const
const today = () => new Date().toISOString().slice(0, 10)

interface Draft {
  title: string
  description: string
  location: string
  is_remote: boolean
  employment_type: (typeof EMPLOYMENT_TYPES)[number]
  category: string
  experience_min: string
  experience_max: string
  salary_min: string
  salary_max: string
  salary_currency: string
  application_deadline: string
  application_url: string
  required_skills: string[]
  preferred_skills: string[]
  critical_skills: string[]
  status: 'open' | 'draft'
}

const EMPTY: Draft = {
  title: '', description: '', location: '', is_remote: false, employment_type: 'full_time', category: '', experience_min: '0', experience_max: '',
  salary_min: '', salary_max: '', salary_currency: '', application_deadline: '', application_url: '', required_skills: [], preferred_skills: [],
  critical_skills: [], status: 'open',
}

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s))

function validate(d: Draft): string | null {
  if (d.title.trim().length < 3) return 'Title must be at least 3 characters.'
  if (d.description.trim().length < 30) return 'Description must be at least 30 characters.'
  const emin = num(d.experience_min) ?? 0
  const emax = num(d.experience_max)
  if (Number.isNaN(emin) || emin < 0 || emin > 40) return 'Minimum experience must be between 0 and 40 years.'
  if (emax !== null && (Number.isNaN(emax) || emax < emin || emax > 50)) return 'Maximum experience must be at least the minimum (and at most 50).'
  const smin = num(d.salary_min)
  const smax = num(d.salary_max)
  if ((smin !== null && (Number.isNaN(smin) || smin < 0)) || (smax !== null && (Number.isNaN(smax) || smax < 0))) return 'Salary must be a positive number.'
  if (smin !== null && smax !== null && smax < smin) return 'Maximum salary must be at least the minimum.'
  if ((smin !== null || smax !== null) && !/^[A-Z]{3}$/.test(d.salary_currency)) return 'Enter a 3-letter currency code (e.g. USD) when giving a salary.'
  if (d.salary_currency && !/^[A-Z]{3}$/.test(d.salary_currency)) return 'Currency must be a 3-letter code such as USD.'
  if (d.application_deadline && d.application_deadline < today()) return 'The application deadline cannot be in the past.'
  if (d.application_url && !/^https?:\/\/\S+/.test(d.application_url)) return 'Application URL must start with http:// or https://.'
  const missingCritical = d.critical_skills.filter((c) => !d.required_skills.some((r) => r.toLowerCase() === c.toLowerCase()))
  if (missingCritical.length) return `Critical skills should also be listed as required: ${missingCritical.join(', ')}.`
  return null
}

function CreateJobForm({ onCreated, onCancel }: { onCreated: (r: JobCreateResult) => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const problem = validate(d)
    if (problem) return setError(problem)
    setError(null)
    setPending(true)
    try {
      const res = await api.post<JobCreateResult>('/recruiter/jobs', {
        title: d.title.trim(),
        description: d.description.trim(),
        location: d.location.trim() || null,
        is_remote: d.is_remote,
        employment_type: d.employment_type,
        category: d.category.trim() || null,
        experience_min: num(d.experience_min) ?? 0,
        experience_max: num(d.experience_max),
        salary_min: num(d.salary_min),
        salary_max: num(d.salary_max),
        salary_currency: d.salary_currency || null,
        application_deadline: d.application_deadline || null,
        application_url: d.application_url.trim() || null,
        required_skills: d.required_skills,
        preferred_skills: d.preferred_skills,
        critical_skills: d.critical_skills,
        status: d.status,
      })
      onCreated(res.data)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card title="New job posting">
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Job title">
            <input className={inputClass} value={d.title} maxLength={200} onChange={(e) => set('title', e.target.value)} required />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description" hint="At least 30 characters. Wording is scanned for discriminatory language.">
            <textarea className={inputClass} rows={6} maxLength={20000} value={d.description} onChange={(e) => set('description', e.target.value)} required />
          </Field>
        </div>
        <Field label="Location">
          <input className={inputClass} value={d.location} maxLength={200} onChange={(e) => set('location', e.target.value)} />
        </Field>
        <Field label="Category">
          <input className={inputClass} value={d.category} maxLength={80} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Engineering" />
        </Field>
        <Field label="Employment type">
          <select className={inputClass} value={d.employment_type} onChange={(e) => set('employment_type', e.target.value as Draft['employment_type'])}>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>{t.replace('_', ' ')}</option>
            ))}
          </select>
        </Field>
        <div className="flex items-end pb-2">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={d.is_remote} onChange={(e) => set('is_remote', e.target.checked)} /> Remote position
          </label>
        </div>
        <Field label="Minimum experience (years)">
          <input className={inputClass} type="number" min={0} max={40} step={0.5} value={d.experience_min} onChange={(e) => set('experience_min', e.target.value)} />
        </Field>
        <Field label="Maximum experience (years)" hint="Leave empty for no upper limit.">
          <input className={inputClass} type="number" min={0} max={50} step={0.5} value={d.experience_max} onChange={(e) => set('experience_max', e.target.value)} />
        </Field>
        <Field label="Salary minimum">
          <input className={inputClass} type="number" min={0} value={d.salary_min} onChange={(e) => set('salary_min', e.target.value)} />
        </Field>
        <Field label="Salary maximum">
          <input className={inputClass} type="number" min={0} value={d.salary_max} onChange={(e) => set('salary_max', e.target.value)} />
        </Field>
        <Field label="Salary currency" hint="3-letter ISO code, required if a salary is given.">
          <input className={inputClass} value={d.salary_currency} maxLength={3} placeholder="USD" onChange={(e) => set('salary_currency', e.target.value.toUpperCase())} />
        </Field>
        <Field label="Application deadline">
          <input className={inputClass} type="date" min={today()} value={d.application_deadline} onChange={(e) => set('application_deadline', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="External application URL (optional)">
            <input className={inputClass} type="url" value={d.application_url} onChange={(e) => set('application_url', e.target.value)} placeholder="https://" />
          </Field>
        </div>
        <div className="sm:col-span-2 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="req-skills" className="text-sm font-medium text-slate-700">Required skills</label>
            <TagInput id="req-skills" value={d.required_skills} onChange={(v) => set('required_skills', v)} />
          </div>
          <div>
            <label htmlFor="pref-skills" className="text-sm font-medium text-slate-700">Preferred skills</label>
            <TagInput id="pref-skills" value={d.preferred_skills} onChange={(v) => set('preferred_skills', v)} />
          </div>
          <div>
            <label htmlFor="crit-skills" className="text-sm font-medium text-slate-700">Critical skills</label>
            <TagInput id="crit-skills" value={d.critical_skills} max={10} onChange={(v) => set('critical_skills', v)} placeholder="Must also be required" />
          </div>
        </div>
        <Field label="Publish as">
          <select className={inputClass} value={d.status} onChange={(e) => set('status', e.target.value as Draft['status'])}>
            <option value="open">Open (visible to candidates)</option>
            <option value="draft">Draft (hidden)</option>
          </select>
        </Field>
        {error && (
          <div className="sm:col-span-2">
            <LoadError message={error} />
          </div>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" loading={pending}>Create job</Button>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button>
        </div>
      </form>
    </Card>
  )
}

function CreateResult({ result, onDismiss }: { result: JobCreateResult; onDismiss: () => void }) {
  return (
    <Card title={`Created: ${result.title}`} actions={<Button variant="ghost" onClick={onDismiss}>Dismiss</Button>}>
      <div className="space-y-3 text-sm">
        <p>
          Status <StatusBadge status={result.status} /> · Verification <StatusBadge status={result.verification_status} />
        </p>
        {result.fairness_findings.length > 0 && (
          <Notice tone="warning">
            <p className="font-medium">This job was flagged for potentially discriminatory wording. Please revise the description.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {result.fairness_findings.map((f, i) => (
                <li key={i}>
                  <span className="font-medium">{f.category.replace(/_/g, ' ')}</span>: “{f.match}” in “…{f.context}…”
                </li>
              ))}
            </ul>
          </Notice>
        )}
        {result.duplicate_of && (
          <Notice tone="warning">
            A job with the same content already exists (id <code>{result.duplicate_of}</code>). Consider closing one of them.
          </Notice>
        )}
        {result.unrecognised_skills.length > 0 && (
          <Notice>
            These skills are not in the skills taxonomy, so they may not be matched against resumes: {result.unrecognised_skills.join(', ')}.
          </Notice>
        )}
        {result.fairness_findings.length === 0 && !result.duplicate_of && result.unrecognised_skills.length === 0 && <p className="text-emerald-700">No issues found.</p>}
      </div>
    </Card>
  )
}

function EditJobPanel({ job, onSaved, onClose }: { job: StaffJob; onSaved: (j: Job) => void; onClose: () => void }) {
  const full = useApi<Job>(`/jobs/${job.id}`)
  const [status, setStatus] = useState(job.status)
  const [deadline, setDeadline] = useState(job.application_deadline ?? '')
  const [description, setDescription] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const currentDescription = description ?? full.data?.description ?? ''

  const save = async () => {
    const body: Record<string, unknown> = {}
    if (status !== job.status) body.status = status
    if (deadline && deadline !== (job.application_deadline ?? '')) body.application_deadline = deadline
    if (description !== null && description.trim() !== (full.data?.description ?? '').trim()) {
      if (description.trim().length < 30) return setError('Description must be at least 30 characters.')
      body.description = description.trim()
    }
    if (!Object.keys(body).length) return setError('Nothing changed.')
    setError(null)
    setPending(true)
    try {
      const res = await api.patch<Job>(`/recruiter/jobs/${job.id}`, body)
      onSaved(res.data)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status">
          <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)} disabled={job.status === 'removed'}>
            {job.status === 'removed' && <option value="removed">removed (by moderation)</option>}
            <option value="draft">draft</option>
            <option value="open">open</option>
            <option value="closed">closed</option>
          </select>
        </Field>
        <Field label="Application deadline" hint="The deadline can be changed but not cleared here.">
          <input className={inputClass} type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </Field>
      </div>
      <Field label="Description" hint="Changing the description re-embeds the job and re-runs the fairness scan.">
        {full.loading ? (
          <Spinner label="Loading description" />
        ) : full.error ? (
          <LoadError message={full.error} onRetry={full.reload} />
        ) : (
          <textarea className={inputClass} rows={6} maxLength={20000} value={currentDescription} onChange={(e) => setDescription(e.target.value)} />
        )}
      </Field>
      {error && <LoadError message={error} />}
      <div className="flex gap-2">
        <Button onClick={save} loading={pending} disabled={job.status === 'removed'}>Save</Button>
        <Button variant="secondary" onClick={onClose} disabled={pending}>Close</Button>
      </div>
    </div>
  )
}

export default function JobManagementPage() {
  const { data, error, loading, reload } = useApi<StaffJob[]>('/recruiter/jobs?limit=100')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<JobCreateResult | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  return (
    <>
      <PageHeader
        title="Job management"
        subtitle="Create postings, update their status and review applicants."
        actions={!creating && <Button onClick={() => { setCreating(true); setCreated(null) }}><Plus className="size-4" aria-hidden /> New job</Button>}
      />
      <div className="space-y-6">
        {creating && (
          <CreateJobForm
            onCancel={() => setCreating(false)}
            onCreated={(r) => {
              setCreated(r)
              setCreating(false)
              void reload()
            }}
          />
        )}
        {created && <CreateResult result={created} onDismiss={() => setCreated(null)} />}

        {loading ? (
          <Spinner />
        ) : error ? (
          <LoadError message={error} onRetry={reload} />
        ) : !data?.length ? (
          <EmptyState title="No jobs yet">Create your first job posting to start receiving applications.</EmptyState>
        ) : (
          <Table head={['Job', 'Status', 'Applicants', 'Salary', 'Deadline', 'Actions']}>
            {data.map((j) => (
              <JobRow key={j.id} job={j} editing={editing === j.id} onEdit={() => setEditing(editing === j.id ? null : j.id)} onSaved={() => { setEditing(null); void reload() }} />
            ))}
          </Table>
        )}
      </div>
    </>
  )
}

function JobRow({ job: j, editing, onEdit, onSaved }: { job: StaffJob; editing: boolean; onEdit: () => void; onSaved: () => void }) {
  const salary = j.salary_min != null || j.salary_max != null
    ? `${formatMoney(j.salary_min, j.salary_currency)}${j.salary_max != null ? ` – ${formatMoney(j.salary_max, j.salary_currency)}` : ''}`
    : '—'
  return (
    <>
      <tr>
        <Td>
          <p className="font-medium text-slate-900">{j.title}</p>
          <p className="text-xs text-slate-500">
            {j.location ?? 'No location'}{j.is_remote ? ' · Remote' : ''} · {j.employment_type.replace('_', ' ')}
          </p>
          {j.verification_status === 'flagged' && <Badge color="red">Flagged wording</Badge>}
        </Td>
        <Td><StatusBadge status={j.status} /></Td>
        <Td>{j.applicant_count}</Td>
        <Td>{salary}</Td>
        <Td>{formatDay(j.application_deadline)}</Td>
        <Td>
          <div className="flex flex-wrap gap-2">
            <Link to={`/recruiter/applicants?job_id=${j.id}`} className="text-sm font-medium text-indigo-700 underline">
              Ranked candidates
            </Link>
            <button type="button" onClick={onEdit} className="text-sm font-medium text-slate-700 underline" aria-expanded={editing}>
              {editing ? 'Close' : 'Edit'}
            </button>
          </div>
        </Td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={6} className="px-4 py-3">
            <EditJobPanel job={j} onSaved={onSaved} onClose={onEdit} />
          </td>
        </tr>
      )}
    </>
  )
}
