import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, Field, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api, getErrorMessage } from '../../services/api'
import { label, type PendingSelection, type SelectionRecord } from '../../types/staff'
import { ConfirmDialog, LoadError } from '../recruiter/staffUi'

const EVIDENCE = [
  { key: 'resume', text: 'Resume and parsed profile' },
  { key: 'interviews', text: 'Interview ratings and assessments' },
  { key: 'ai_summary', text: 'AI candidate review (decision support only)' },
  { key: 'recruiter_notes', text: 'Recruiter notes and application history' },
] as const

function DecisionForm({ p, onDone, onCancel }: { p: PendingSelection; onDone: () => void; onCancel: () => void }) {
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved')
  const [justification, setJustification] = useState('')
  const [evidence, setEvidence] = useState<Record<string, boolean>>({ resume: false, interviews: false, ai_summary: false, recruiter_notes: false })
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = justification.trim()
  const anyEvidence = Object.values(evidence).some(Boolean)
  const valid = trimmed.length >= 10 && anyEvidence

  const submit = async () => {
    setPending(true)
    setError(null)
    try {
      await api.post(`/hr/selections/${p.application_id}/approve`, { decision, justification: trimmed, evidence_reviewed: evidence })
      setConfirming(false)
      onDone()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-4 rounded-lg bg-slate-50 p-4">
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Decision</legend>
        <div className="mt-1 flex gap-4 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="radio" name={`decision-${p.application_id}`} checked={decision === 'approved'} onChange={() => setDecision('approved')} /> Approve selection
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="radio" name={`decision-${p.application_id}`} checked={decision === 'rejected'} onChange={() => setDecision('rejected')} /> Reject
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Evidence reviewed</legend>
        <div className="mt-1 grid gap-1 text-sm sm:grid-cols-2">
          {EVIDENCE.map((e) => (
            <label key={e.key} className="inline-flex items-center gap-2">
              <input type="checkbox" checked={evidence[e.key]} onChange={(ev) => setEvidence((s) => ({ ...s, [e.key]: ev.target.checked }))} /> {e.text}
            </label>
          ))}
        </div>
        {!anyEvidence && <p className="mt-1 text-xs text-rose-600">Tick at least one item you reviewed.</p>}
      </fieldset>
      <Field label="Justification (required, at least 10 characters)" hint={`${trimmed.length} / 5000`}>
        <textarea className={inputClass} rows={4} maxLength={5000} value={justification} onChange={(e) => setJustification(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button variant={decision === 'rejected' ? 'danger' : 'primary'} disabled={!valid} onClick={() => { setError(null); setConfirming(true) }}>
          {decision === 'approved' ? 'Approve selection…' : 'Reject candidate…'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={decision === 'approved' ? `Approve ${p.candidate_name} for ${p.job_title}?` : `Reject ${p.candidate_name}?`}
        confirmLabel={decision === 'approved' ? 'Record approval' : 'Record rejection'}
        variant={decision === 'rejected' ? 'danger' : 'primary'}
        pending={pending}
        error={error}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void submit()}
      >
        <p>This is the official human hiring decision, recorded under your name with your justification. It cannot be changed afterwards.</p>
        {decision === 'rejected' && <p className="mt-2">The application is moved to “rejected” and the candidate is notified.</p>}
        {decision === 'approved' && <p className="mt-2">You can then generate an offer for this candidate.</p>}
      </ConfirmDialog>
    </div>
  )
}

export default function SelectionApprovalPage() {
  const pending = useApi<PendingSelection[]>('/hr/selections/pending')
  const history = useApi<SelectionRecord[]>('/hr/selections')
  const [open, setOpen] = useState<string | null>(null)

  const reload = () => {
    void pending.reload()
    void history.reload()
  }

  return (
    <>
      <PageHeader title="Selection approval" subtitle="Approve or reject shortlisted and interviewed candidates." />
      <div className="mb-6">
        <Notice tone="warning">
          <span className="inline-flex items-center gap-2 font-medium"><ShieldCheck className="size-4" aria-hidden /> This is the official human hiring decision. AI scores cannot make or trigger it.</span>
        </Notice>
      </div>

      <Card title="Awaiting decision">
        {pending.loading ? (
          <Spinner />
        ) : pending.error ? (
          <LoadError message={pending.error} onRetry={pending.reload} />
        ) : !pending.data?.length ? (
          <EmptyState title="No candidates awaiting a decision">Shortlisted or interviewed candidates without a decision appear here.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pending.data.map((p) => (
              <li key={p.application_id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link to={`/hr/candidates/${p.application_id}`} className="font-medium text-indigo-700 underline">{p.candidate_name}</Link>
                    <p className="text-sm text-slate-600">{p.job_title}</p>
                    <div className="mt-1"><StatusBadge status={p.status} /></div>
                  </div>
                  <div className="text-sm">
                    {p.interviews.length === 0 ? (
                      <p className="text-slate-500">No interviews recorded</p>
                    ) : (
                      <ul className="space-y-1">
                        {p.interviews.map((iv, i) => (
                          <li key={i} className="flex flex-wrap items-center gap-1 text-xs">
                            <span className="font-medium">{iv.round}</span>
                            <StatusBadge status={iv.status} />
                            <span>{iv.rating != null ? `${iv.rating}/5` : 'no rating'}</span>
                            {iv.recommendation && <span className="text-slate-500">{label(iv.recommendation)}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Button variant={open === p.application_id ? 'secondary' : 'primary'} onClick={() => setOpen(open === p.application_id ? null : p.application_id)} aria-expanded={open === p.application_id}>
                    {open === p.application_id ? 'Close' : 'Decide'}
                  </Button>
                </div>
                {open === p.application_id && (
                  <div className="mt-3">
                    <DecisionForm p={p} onCancel={() => setOpen(null)} onDone={() => { setOpen(null); reload() }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="mt-6">
        <h2 className="mb-3 font-semibold text-slate-900">Decision history</h2>
        {history.loading ? (
          <Spinner />
        ) : history.error ? (
          <LoadError message={history.error} onRetry={history.reload} />
        ) : !history.data?.length ? (
          <EmptyState title="No decisions recorded yet" />
        ) : (
          <Table head={['Candidate', 'Job', 'Decision', 'Justification', 'Date', 'Offer']}>
            {history.data.map((s) => (
              <tr key={s.id}>
                <Td className="font-medium text-slate-900">{s.candidate_name}</Td>
                <Td>{s.job_title}</Td>
                <Td><StatusBadge status={s.decision} /></Td>
                <Td className="max-w-xs whitespace-pre-line">{s.justification}</Td>
                <Td>{formatDate(s.created_at, true)}</Td>
                <Td>
                  {s.decision !== 'approved' ? (
                    '—'
                  ) : s.has_offer ? (
                    <Badge color="green">Offer created</Badge>
                  ) : (
                    <Link to={`/hr/offers/new?application_id=${s.application_id}`} className="text-sm font-medium text-indigo-700 underline">Generate offer</Link>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </>
  )
}
