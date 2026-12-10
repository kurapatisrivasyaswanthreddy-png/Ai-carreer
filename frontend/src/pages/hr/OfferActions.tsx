/** Authorize / send / withdraw actions for one offer, used by the offers table and the offer detail page. */
import { useState } from 'react'
import { Button, Notice } from '../../components/ui'
import { api, getErrorMessage } from '../../services/api'
import type { Agent21Output } from '../../types/staff'
import { ConfirmDialog, LoadError } from '../recruiter/staffUi'

type Action = 'authorize' | 'send' | 'withdraw'

const WITHDRAWABLE = ['draft', 'authorized', 'sent', 'send_failed', 'expired']

export function OfferActions({ offerId, status, candidateName, onChanged, compact = false }: { offerId: string; status: string; candidateName?: string; onChanged: () => void; compact?: boolean }) {
  const [confirm, setConfirm] = useState<Action | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sendResult, setSendResult] = useState<Agent21Output | null>(null)

  const run = async (action: Action) => {
    setPending(true)
    setError(null)
    try {
      if (action === 'authorize') await api.post(`/offers/${offerId}/approve`)
      if (action === 'withdraw') await api.post(`/offers/${offerId}/withdraw`)
      if (action === 'send') {
        const res = await api.post<Agent21Output>(`/offers/${offerId}/send`)
        setSendResult(res.data)
      }
      setConfirm(null)
      onChanged()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  const who = candidateName ? ` for ${candidateName}` : ''
  const size = compact ? 'px-3 py-1 text-xs' : undefined

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {status === 'draft' && (
          <Button className={size} onClick={() => { setError(null); setConfirm('authorize') }} disabled={pending}>Authorize</Button>
        )}
        {(status === 'authorized' || status === 'send_failed') && (
          <Button className={size} onClick={() => { setError(null); setConfirm('send') }} disabled={pending}>
            {status === 'send_failed' ? 'Retry selection email' : 'Send selection email'}
          </Button>
        )}
        {WITHDRAWABLE.includes(status) && (
          <Button className={size} variant="secondary" onClick={() => { setError(null); setConfirm('withdraw') }} disabled={pending}>Withdraw</Button>
        )}
        {!['draft', 'authorized', 'send_failed'].includes(status) && !WITHDRAWABLE.includes(status) && <span className="text-xs text-slate-500">No actions</span>}
      </div>
      {error && !confirm && <LoadError message={error} />}
      {sendResult && (
        <div className="space-y-1">
          <Notice tone={sendResult.email_status === 'sent' ? 'info' : 'warning'}>
            Email status: <strong>{sendResult.email_status ?? 'unknown'}</strong> · offer is now <strong>{sendResult.offer_status.replace(/_/g, ' ')}</strong>
            {sendResult.email_status === 'logged' && ' · "logged" means the email was recorded but NOT delivered to a mail server.'}
          </Notice>
          {sendResult.warnings.map((w, i) => <Notice key={i} tone="warning">{w}</Notice>)}
        </div>
      )}

      <ConfirmDialog
        open={confirm === 'authorize'}
        title={`Authorize this offer${who}?`}
        confirmLabel="Authorize offer"
        pending={pending}
        error={error}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void run('authorize')}
      >
        You confirm that you reviewed the letter and terms. Authorization is recorded under your name and is required before the selection email can be sent.
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'send'}
        title={`Send the selection email${who}?`}
        confirmLabel="Send email"
        pending={pending}
        error={error}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void run('send')}
      >
        Agent 21 sends the official selection email with the offer PDF once. Duplicate sends are blocked.
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === 'withdraw'}
        title={`Withdraw this offer${who}?`}
        confirmLabel="Withdraw offer"
        variant="danger"
        pending={pending}
        error={error}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void run('withdraw')}
      >
        This cannot be undone. A withdrawn offer can no longer be sent or accepted.
      </ConfirmDialog>
    </div>
  )
}
