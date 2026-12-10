import { useState } from 'react'
import { Button, ErrorAlert, Field, Spinner, StatusBadge, formatDate, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { Application } from '../../types/api'
import { toDateInput } from './format'

const TERMINAL = ['rejected', 'offer_accepted', 'offer_declined', 'withdrawn']

/** Expanded view of one application: history, notes, follow-up date and withdraw. */
export function ApplicationDetail({ id, onChanged }: { id: string; onChanged: (a: Application) => void }) {
  const detail = useApi<Application>(`/applications/${id}`)
  if (detail.loading && !detail.data) return <Spinner label="Loading application" />
  if (detail.error || !detail.data) return <ErrorAlert message={detail.error ?? 'Not found.'} onRetry={detail.reload} />
  return <Editor key={detail.data.last_activity_at ?? detail.data.id} app={detail.data} onChanged={(a) => { onChanged(a); void detail.reload() }} />
}

function Editor({ app, onChanged }: { app: Application; onChanged: (a: Application) => void }) {
  const [notes, setNotes] = useState(app.candidate_notes ?? '')
  const [followUp, setFollowUp] = useState(toDateInput(app.follow_up_at))
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const [reason, setReason] = useState('')
  const patch = useAction(async (body: Record<string, unknown>) => (await api.patch<Application>(`/applications/${app.id}`, body)).data)

  const saveNotes = async () => {
    const body: Record<string, unknown> = { candidate_notes: notes }
    if (followUp) body.follow_up_at = new Date(`${followUp}T09:00:00`).toISOString()
    const a = await patch.run(body)
    if (a) onChanged(a)
  }
  const withdraw = async () => {
    const a = await patch.run({ status: 'withdrawn', ...(reason.trim() ? { note: reason.trim() } : {}) })
    if (a) {
      setConfirmWithdraw(false)
      onChanged(a)
    }
  }

  return (
    <div className="grid gap-4 bg-slate-50 p-4 md:grid-cols-2">
      <div>
        <p className="mb-2 text-sm font-medium text-slate-800">Status history</p>
        {app.history?.length ? (
          <ol className="space-y-2 border-l border-slate-300 pl-4 text-sm">
            {app.history.map((h, i) => (
              <li key={i}>
                <span className="text-xs text-slate-500">{formatDate(h.at, true)}</span>
                <div>{h.from ? <><StatusBadge status={h.from} /> → </> : null}<StatusBadge status={h.to} /></div>
                {h.note && <p className="text-xs text-slate-600">{h.note}</p>}
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-slate-500">No status changes recorded.</p>}
        {app.cover_letter && (
          <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Cover letter</summary><p className="mt-1 whitespace-pre-line text-slate-700">{app.cover_letter}</p></details>
        )}
      </div>
      <div className="space-y-3">
        <Field label="My notes (private)">
          <textarea className={inputClass} rows={4} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Field label="Follow-up reminder date">
          <input type="date" className={inputClass} value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button loading={patch.pending && !confirmWithdraw} onClick={saveNotes}>Save notes</Button>
          {!TERMINAL.includes(app.status) && !confirmWithdraw && <Button variant="secondary" onClick={() => setConfirmWithdraw(true)}>Withdraw application</Button>}
        </div>
        {confirmWithdraw && (
          <div role="alertdialog" aria-label="Confirm withdrawal" className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            <p>Withdraw this application? The employer will see it as withdrawn.</p>
            <Field label="Reason (optional)"><input className={inputClass} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <div className="flex gap-2">
              <Button variant="danger" loading={patch.pending} onClick={withdraw}>Yes, withdraw</Button>
              <Button variant="secondary" onClick={() => setConfirmWithdraw(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {patch.error && <ErrorAlert message={patch.error} />}
      </div>
    </div>
  )
}
