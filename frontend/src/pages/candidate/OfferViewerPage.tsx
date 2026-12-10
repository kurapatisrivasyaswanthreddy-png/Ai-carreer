import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, Card, ErrorAlert, Field, Notice, PageHeader, Spinner, StatusBadge, formatDate, formatMoney, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api, openProtectedFile } from '../../services/api'
import type { Offer } from '../../types/api'
import { isPastDay } from './format'

interface RespondResult {
  id: string
  status: string
  joining?: { joining_date: string; reporting_location: string; hr_contact_name: string; hr_contact_email: string }
}

export default function OfferViewerPage() {
  const { offerId = '' } = useParams()
  const offer = useApi<Offer>(`/offers/${offerId}`)
  const [reviewed, setReviewed] = useState(false)
  const [decision, setDecision] = useState<'accepted' | 'declined' | null>(null)
  const [reason, setReason] = useState('')
  const [result, setResult] = useState<RespondResult | null>(null)

  const pdf = useAction(async () => openProtectedFile(`/offers/${offerId}/pdf`, `offer-${offerId}.pdf`))
  const respond = useAction(async () =>
    (await api.post<RespondResult>(`/offers/${offerId}/respond`, { decision, reason: reason.trim() || null, confirm_reviewed_terms: reviewed })).data)

  if (offer.loading && !offer.data) return <Spinner label="Loading offer" />
  if (offer.error || !offer.data) return <ErrorAlert message={offer.error ?? 'Offer not found.'} onRetry={offer.reload} />
  const o = offer.data
  const deadlinePassed = isPastDay(o.response_deadline)
  const canRespond = o.status === 'sent' && !o.response && !result && !deadlinePassed

  const onConfirm = async () => {
    const r = await respond.run()
    if (r) {
      setResult(r)
      setDecision(null)
      void offer.reload()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${o.designation}${o.company_name ? ` at ${o.company_name}` : ''}`}
        subtitle={<Link to="/candidate/offers" className="text-indigo-600 hover:underline">← All offers</Link>}
        actions={o.has_pdf && <Button variant="secondary" loading={pdf.pending} onClick={() => void pdf.run()}><Download className="size-4" aria-hidden /> Download PDF</Button>}
      />
      {pdf.error && <ErrorAlert message={pdf.error} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Offer letter">
            {o.letter_text ? <div className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{o.letter_text}</div> : <p className="text-sm text-slate-500">The letter text is not available.</p>}
          </Card>
          <Card title="Employment conditions">
            {o.employment_conditions ? <div className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{o.employment_conditions}</div> : <p className="text-sm text-slate-500">No separate employment conditions were attached.</p>}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Key terms">
            <dl className="space-y-2 text-sm">
              <div><dt className="text-slate-500">Status</dt><dd><StatusBadge status={o.status} /></dd></div>
              <div><dt className="text-slate-500">Salary</dt><dd className="font-medium">{formatMoney(o.salary_amount, o.salary_currency)} per {o.salary_period === 'annual' ? 'year' : 'month'}</dd></div>
              <div><dt className="text-slate-500">Joining date</dt><dd>{formatDate(o.joining_date)}</dd></div>
              <div><dt className="text-slate-500">Reporting location</dt><dd>{o.reporting_location}</dd></div>
              <div><dt className="text-slate-500">Respond by</dt><dd>{formatDate(o.response_deadline)}</dd></div>
              <div><dt className="text-slate-500">HR contact</dt><dd>{o.hr_contact_name} · <a href={`mailto:${o.hr_contact_email}`} className="text-indigo-600 hover:underline">{o.hr_contact_email}</a></dd></div>
              <div><dt className="text-slate-500">Sent</dt><dd>{formatDate(o.sent_at, true)}</dd></div>
            </dl>
          </Card>

          <Card title="Your response">
            {result?.joining ? (
              <div className="space-y-2 text-sm text-emerald-900">
                <p className="font-medium">You accepted this offer.</p>
                <p>Joining date: {formatDate(result.joining.joining_date)}</p>
                <p>Report to: {result.joining.reporting_location}</p>
                <p>HR contact: {result.joining.hr_contact_name} · <a href={`mailto:${result.joining.hr_contact_email}`} className="underline">{result.joining.hr_contact_email}</a></p>
              </div>
            ) : result ? (
              <p className="text-sm">Your response was recorded. Offer status: <StatusBadge status={result.status} /></p>
            ) : o.response ? (
              <p className="text-sm">You {o.response.decision} this offer on {formatDate(o.response.at, true)}.{o.response.reason && <> Reason: {o.response.reason}</>}</p>
            ) : !canRespond ? (
              <Notice tone="warning">{deadlinePassed && o.status === 'sent' ? 'The response deadline has passed.' : `This offer is ${o.status.replace('_', ' ')} and cannot be answered.`}</Notice>
            ) : (
              <div className="space-y-3 text-sm">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1 size-4 accent-indigo-600" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
                  <span>I have reviewed the full offer and employment conditions</span>
                </label>
                {decision === null ? (
                  <div className="flex gap-2">
                    <Button disabled={!reviewed} onClick={() => setDecision('accepted')}>Accept</Button>
                    <Button variant="secondary" disabled={!reviewed} onClick={() => setDecision('declined')}>Decline</Button>
                  </div>
                ) : (
                  <div role="alertdialog" aria-label="Confirm response" className="space-y-3 rounded-lg border border-slate-300 bg-slate-50 p-3">
                    <p className="font-medium">
                      {decision === 'accepted' ? 'Accept' : 'Decline'} the offer for {o.designation}? This cannot be changed afterwards.
                    </p>
                    <Field label={decision === 'declined' ? 'Reason (optional, shared with HR)' : 'Message (optional)'}>
                      <textarea className={inputClass} rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
                    </Field>
                    <div className="flex gap-2">
                      <Button variant={decision === 'accepted' ? 'primary' : 'danger'} loading={respond.pending} disabled={!reviewed} onClick={onConfirm}>
                        Confirm {decision === 'accepted' ? 'acceptance' : 'decline'}
                      </Button>
                      <Button variant="secondary" disabled={respond.pending} onClick={() => setDecision(null)}>Back</Button>
                    </div>
                  </div>
                )}
                {respond.error && <ErrorAlert message={respond.error} />}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
