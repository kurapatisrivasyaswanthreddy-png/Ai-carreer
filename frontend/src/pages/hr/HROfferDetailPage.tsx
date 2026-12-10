import { ArrowLeft, FileDown } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, Card, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate, formatMoney } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { getErrorMessage, openProtectedFile } from '../../services/api'
import type { Offer } from '../../types/api'
import { formatDay } from '../../types/staff'
import { LoadError } from '../recruiter/staffUi'
import { OfferActions } from './OfferActions'

export default function HROfferDetailPage() {
  const { offerId = '' } = useParams()
  const { data: o, error, loading, reload } = useApi<Offer>(`/offers/${offerId}`)
  const [pdfPending, setPdfPending] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)

  const downloadPdf = async () => {
    setPdfPending(true)
    setPdfError(null)
    try {
      await openProtectedFile(`/offers/${offerId}/pdf`, `offer-${offerId}.pdf`)
    } catch (err) {
      setPdfError(getErrorMessage(err))
    } finally {
      setPdfPending(false)
    }
  }

  const back = (
    <Link to="/hr/offers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden /> All offers
    </Link>
  )
  if (loading) return <>{back}<Spinner /></>
  if (error) return <>{back}<LoadError message={error} onRetry={reload} /></>
  if (!o) return back

  return (
    <>
      {back}
      <PageHeader
        title={`${o.designation}${o.candidate_name ? ` · ${o.candidate_name}` : ''}`}
        subtitle={o.company_name ?? undefined}
        actions={<StatusBadge status={o.status} />}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card
            title="Offer letter"
            actions={o.has_pdf && <Button variant="secondary" onClick={downloadPdf} loading={pdfPending}><FileDown className="size-4" aria-hidden /> PDF</Button>}
          >
            {pdfError && <div className="mb-3"><LoadError message={pdfError} /></div>}
            {o.letter_text ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">{o.letter_text}</pre>
            ) : (
              <p className="text-sm text-slate-500">No letter text stored.</p>
            )}
          </Card>
          <Card title="Employment conditions">
            {o.employment_conditions ? (
              <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800">{o.employment_conditions}</pre>
            ) : (
              <p className="text-sm text-slate-500">No employment conditions attached to the template.</p>
            )}
          </Card>
          <Card title="Selection emails">
            {!o.emails?.length ? (
              <p className="text-sm text-slate-500">No email has been sent for this offer yet.</p>
            ) : (
              <Table head={['Status', 'Provider', 'Attempts', 'Sent']}>
                {o.emails.map((e) => (
                  <tr key={e.id}>
                    <Td><StatusBadge status={e.status} /></Td>
                    <Td>{e.provider}</Td>
                    <Td>{e.attempts}</Td>
                    <Td>{formatDate(e.sent_at, true)}</Td>
                  </tr>
                ))}
              </Table>
            )}
            {o.emails?.some((e) => e.status === 'logged') && (
              <div className="mt-3"><Notice tone="warning">“Logged” means the email backend recorded the message but did not deliver it to a mail server.</Notice></div>
            )}
            <p className="mt-3 text-xs"><Link to="/hr/emails" className="underline">Full email history</Link></p>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Actions">
            <OfferActions offerId={o.id} status={o.status} candidateName={o.candidate_name} onChanged={() => void reload()} />
          </Card>
          <Card title="Terms">
            <dl className="space-y-2 text-sm">
              {[
                ['Salary', `${formatMoney(o.salary_amount, o.salary_currency)} per ${o.salary_period === 'annual' ? 'year' : 'month'}`],
                ['Joining date', formatDay(o.joining_date)],
                ['Reporting location', o.reporting_location],
                ['Respond by', formatDay(o.response_deadline)],
                ['HR contact', `${o.hr_contact_name} (${o.hr_contact_email})`],
                ['Created', formatDate(o.created_at, true)],
                ['Authorized', formatDate(o.authorized_at, true)],
                ['Sent', formatDate(o.sent_at, true)],
                ['Drafted by', o.generated_by_agent],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="text-slate-900">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card title="Candidate response">
            {o.response ? (
              <div className="space-y-1 text-sm">
                <StatusBadge status={o.response.decision} />
                <p className="text-slate-600">{formatDate(o.response.at, true)}</p>
                {o.response.reason && <p className="whitespace-pre-line text-slate-800">{o.response.reason}</p>}
              </div>
            ) : (
              <p className="text-sm text-slate-500">{o.status === 'expired' ? 'The response deadline passed without an answer.' : 'No response yet.'}</p>
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
