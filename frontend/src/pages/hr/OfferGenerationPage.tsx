import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Badge, Button, Card, EmptyState, Field, Notice, PageHeader, Spinner, formatDate, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api, getErrorMessage } from '../../services/api'
import { formatDay, type DefaultTemplateBody, type GeneratedOffer, type OfferTemplate, type SelectionRecord } from '../../types/staff'
import { ConfirmDialog, LoadError } from '../recruiter/staffUi'

const today = () => new Date().toISOString().slice(0, 10)

function placeholdersIn(body: string): string[] {
  return [...new Set([...body.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]))]
}

function TemplateEditor({ defaults, onCreated, onCancel }: { defaults: DefaultTemplateBody; onCreated: () => void; onCancel: () => void }) {
  const [name, setName] = useState('Standard offer')
  const [body, setBody] = useState(defaults.body)
  const [conditions, setConditions] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const unknown = placeholdersIn(body).filter((p) => !defaults.placeholders.includes(p))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Name must be at least 2 characters.')
    if (body.trim().length < 50) return setError('The letter body must be at least 50 characters.')
    if (conditions.trim().length < 20) return setError('Employment conditions must be at least 20 characters.')
    if (unknown.length) return setError(`Unknown placeholders: ${unknown.join(', ')}`)
    setError(null)
    setPending(true)
    try {
      await api.post('/hr/templates', { name: name.trim(), body, employment_conditions: conditions.trim() })
      onCreated()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-3 rounded-lg bg-slate-50 p-4">
      <Field label="Template name" hint="Saving with an existing name creates a new version.">
        <input className={inputClass} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Letter body">
        <textarea className={`${inputClass} font-mono`} rows={12} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <p className="text-xs text-slate-600">
        Allowed placeholders: {defaults.placeholders.map((p) => <code key={p} className="mr-1 rounded bg-white px-1">{`{${p}}`}</code>)}
      </p>
      {unknown.length > 0 && <Notice tone="warning">Unknown placeholders will be rejected: {unknown.join(', ')}</Notice>}
      <Field label="Employment conditions" hint="Attached to every offer letter that uses this template (at least 20 characters).">
        <textarea className={inputClass} rows={6} maxLength={20000} value={conditions} onChange={(e) => setConditions(e.target.value)} />
      </Field>
      {error && <LoadError message={error} />}
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>Save template</Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>Cancel</Button>
      </div>
    </form>
  )
}

function TemplatesCard({ templates, reload }: { templates: ReturnType<typeof useApi<OfferTemplate[]>>; reload: () => void }) {
  const defaults = useApi<DefaultTemplateBody>('/hr/templates/default-body')
  const [creating, setCreating] = useState(false)
  const [approve, setApprove] = useState<OfferTemplate | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const doApprove = async () => {
    if (!approve) return
    setPending(true)
    setError(null)
    try {
      await api.post(`/hr/templates/${approve.id}/approve`)
      setApprove(null)
      reload()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Card title="Offer templates" actions={!creating && <Button variant="secondary" onClick={() => setCreating(true)} disabled={!defaults.data}>New template</Button>}>
      {templates.loading ? (
        <Spinner />
      ) : templates.error ? (
        <LoadError message={templates.error} onRetry={templates.reload} />
      ) : !templates.data?.length ? (
        <p className="text-sm text-slate-500">No templates yet. Create one and approve it before generating offers.</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {templates.data.map((t) => (
            <li key={t.id} className="py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium text-slate-900">{t.name}</span> <span className="text-slate-500">v{t.version} · {formatDate(t.created_at)}</span>
                </span>
                <span className="flex items-center gap-2">
                  {t.is_approved ? <Badge color="green">Approved</Badge> : <Badge color="amber">Not approved</Badge>}
                  <button type="button" className="text-xs underline" onClick={() => setPreview(preview === t.id ? null : t.id)} aria-expanded={preview === t.id}>
                    {preview === t.id ? 'Hide' : 'View'}
                  </button>
                  {!t.is_approved && <Button className="px-3 py-1 text-xs" onClick={() => { setError(null); setApprove(t) }}>Approve</Button>}
                </span>
              </div>
              {preview === t.id && (
                <div className="mt-2 space-y-2">
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{t.body}</pre>
                  <p className="text-xs font-medium text-slate-700">Employment conditions</p>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{t.employment_conditions}</pre>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {defaults.error && <div className="mt-3"><LoadError message={defaults.error} onRetry={defaults.reload} /></div>}
      {creating && defaults.data && <TemplateEditor defaults={defaults.data} onCancel={() => setCreating(false)} onCreated={() => { setCreating(false); reload() }} />}
      <ConfirmDialog
        open={approve !== null}
        title={`Approve template “${approve?.name} v${approve?.version}”?`}
        confirmLabel="Approve template"
        pending={pending}
        error={error}
        onCancel={() => setApprove(null)}
        onConfirm={() => void doApprove()}
      >
        Approved templates can be used by Agent 21 to draft official offer letters. Review the wording and employment conditions first.
      </ConfirmDialog>
    </Card>
  )
}

interface Terms {
  application_id: string
  template_id: string
  designation: string
  salary_amount: string
  salary_currency: string
  salary_period: 'annual' | 'monthly'
  joining_date: string
  reporting_location: string
  response_deadline: string
  hr_contact_name: string
  hr_contact_email: string
}

function validateTerms(t: Terms): string | null {
  if (!t.application_id) return 'Choose an approved selection.'
  if (!t.template_id) return 'Choose an approved template.'
  if (t.designation.trim().length < 2) return 'Designation is required.'
  const amount = Number(t.salary_amount)
  if (!t.salary_amount || Number.isNaN(amount) || amount <= 0) return 'Salary must be a positive number.'
  if (!/^[A-Z]{3}$/.test(t.salary_currency)) return 'Currency must be a 3-letter code such as USD.'
  if (!t.response_deadline) return 'Response deadline is required.'
  if (!t.joining_date) return 'Joining date is required.'
  if (t.response_deadline < today()) return 'The response deadline must not be in the past.'
  if (t.response_deadline >= t.joining_date) return 'The response deadline must be before the joining date.'
  if (t.reporting_location.trim().length < 2) return 'Reporting location is required.'
  if (t.hr_contact_name.trim().length < 2) return 'HR contact name is required.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.hr_contact_email)) return 'Enter a valid HR contact email.'
  return null
}

export default function OfferGenerationPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const selections = useApi<SelectionRecord[]>('/hr/selections')
  const templates = useApi<OfferTemplate[]>('/hr/templates')
  const [t, setT] = useState<Terms>({
    application_id: params.get('application_id') ?? '', template_id: '', designation: '', salary_amount: '', salary_currency: '', salary_period: 'annual',
    joining_date: '', reporting_location: '', response_deadline: '', hr_contact_name: '', hr_contact_email: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const set = <K extends keyof Terms>(k: K, v: Terms[K]) => setT((p) => ({ ...p, [k]: v }))

  const eligible = (selections.data ?? []).filter((s) => s.decision === 'approved' && !s.has_offer)
  const approvedTemplates = (templates.data ?? []).filter((x) => x.is_approved)
  const chosen = eligible.find((s) => s.application_id === t.application_id)

  const review = (e: FormEvent) => {
    e.preventDefault()
    const problem = validateTerms(t)
    if (problem) return setError(problem)
    setError(null)
    setConfirming(true)
  }

  const generate = async () => {
    setPending(true)
    setError(null)
    try {
      const res = await api.post<GeneratedOffer>('/offers/generate', {
        ...t,
        designation: t.designation.trim(),
        salary_amount: Number(t.salary_amount),
        reporting_location: t.reporting_location.trim(),
        hr_contact_name: t.hr_contact_name.trim(),
        hr_contact_email: t.hr_contact_email.trim(),
      })
      navigate(`/hr/offers/${res.data.id}`)
    } catch (err) {
      setError(getErrorMessage(err))
      setConfirming(false)
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <PageHeader title="Generate offer" subtitle={<>Drafts are reviewed and authorized on the <Link to="/hr/offers" className="font-medium text-indigo-700 underline">offers page</Link>.</>} />
      <div className="mb-6">
        <Notice>
          Agent 21 drafts the offer letter only from the approved selection, an approved company template and the terms you enter below. It never invents salary, dates or
          contacts: missing terms block generation. The draft is not sent until an HR user authorizes it.
        </Notice>
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Card title="Offer terms">
            {selections.loading || templates.loading ? (
              <Spinner />
            ) : selections.error ? (
              <LoadError message={selections.error} onRetry={selections.reload} />
            ) : eligible.length === 0 ? (
              <EmptyState title="No approved selections without an offer">
                Approve a candidate in <Link to="/hr/selections" className="underline">Selection approval</Link> first.
              </EmptyState>
            ) : (
              <form onSubmit={review} noValidate className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="Approved selection">
                    <select className={inputClass} value={t.application_id} onChange={(e) => set('application_id', e.target.value)}>
                      <option value="">Choose a candidate…</option>
                      {eligible.map((s) => (
                        <option key={s.application_id} value={s.application_id}>{s.candidate_name} — {s.job_title} (approved {formatDate(s.created_at)})</option>
                      ))}
                    </select>
                  </Field>
                  {t.application_id && !chosen && <p className="mt-1 text-xs text-rose-600">That selection is not approved or already has an offer.</p>}
                </div>
                <div className="sm:col-span-2">
                  <Field label="Approved template">
                    <select className={inputClass} value={t.template_id} onChange={(e) => set('template_id', e.target.value)}>
                      <option value="">Choose a template…</option>
                      {approvedTemplates.map((x) => <option key={x.id} value={x.id}>{x.name} v{x.version}</option>)}
                    </select>
                  </Field>
                  {approvedTemplates.length === 0 && <p className="mt-1 text-xs text-amber-700">No approved templates. Create and approve one in the templates panel.</p>}
                </div>
                <Field label="Designation">
                  <input className={inputClass} value={t.designation} maxLength={200} onChange={(e) => set('designation', e.target.value)} placeholder={chosen?.job_title} />
                </Field>
                <Field label="Reporting location">
                  <input className={inputClass} value={t.reporting_location} maxLength={300} onChange={(e) => set('reporting_location', e.target.value)} />
                </Field>
                <Field label="Salary amount">
                  <input className={inputClass} type="number" min={0} step="any" value={t.salary_amount} onChange={(e) => set('salary_amount', e.target.value)} />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Currency">
                    <input className={inputClass} value={t.salary_currency} maxLength={3} placeholder="USD" onChange={(e) => set('salary_currency', e.target.value.toUpperCase())} />
                  </Field>
                  <Field label="Period">
                    <select className={inputClass} value={t.salary_period} onChange={(e) => set('salary_period', e.target.value as Terms['salary_period'])}>
                      <option value="annual">Annual</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </Field>
                </div>
                <Field label="Response deadline" hint="Must be before the joining date.">
                  <input className={inputClass} type="date" min={today()} value={t.response_deadline} onChange={(e) => set('response_deadline', e.target.value)} />
                </Field>
                <Field label="Joining date">
                  <input className={inputClass} type="date" min={t.response_deadline || today()} value={t.joining_date} onChange={(e) => set('joining_date', e.target.value)} />
                </Field>
                <Field label="HR contact name">
                  <input className={inputClass} value={t.hr_contact_name} maxLength={120} onChange={(e) => set('hr_contact_name', e.target.value)} />
                </Field>
                <Field label="HR contact email">
                  <input className={inputClass} type="email" value={t.hr_contact_email} onChange={(e) => set('hr_contact_email', e.target.value)} />
                </Field>
                {error && <div className="sm:col-span-2"><LoadError message={error} /></div>}
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={pending}>Review and generate draft</Button>
                </div>
              </form>
            )}
          </Card>
        </div>
        <div className="lg:col-span-2">
          <TemplatesCard templates={templates} reload={() => void templates.reload()} />
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Generate offer draft?"
        confirmLabel="Generate draft"
        pending={pending}
        error={error}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void generate()}
      >
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
          <dt className="text-slate-500">Candidate</dt><dd>{chosen?.candidate_name}</dd>
          <dt className="text-slate-500">Designation</dt><dd>{t.designation}</dd>
          <dt className="text-slate-500">Salary</dt><dd>{t.salary_currency} {Number(t.salary_amount).toLocaleString()} / {t.salary_period === 'annual' ? 'year' : 'month'}</dd>
          <dt className="text-slate-500">Respond by</dt><dd>{formatDay(t.response_deadline)}</dd>
          <dt className="text-slate-500">Joining</dt><dd>{formatDay(t.joining_date)}</dd>
          <dt className="text-slate-500">Location</dt><dd>{t.reporting_location}</dd>
        </dl>
        <p className="mt-2">A draft letter and PDF are created. Nothing is sent to the candidate yet.</p>
      </ConfirmDialog>
    </>
  )
}
