import { useState } from 'react'
import { Link } from 'react-router'
import { Card, EmptyState, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { EmailRecord, EmailStatusSummary } from '../../types/staff'
import { CountList, LoadError } from '../recruiter/staffUi'

export default function EmailHistoryPage() {
  const history = useApi<EmailRecord[]>('/notifications/email-history?limit=100')
  const status = useApi<EmailStatusSummary>('/notifications/email-status')
  const [open, setOpen] = useState<string | null>(null)

  return (
    <>
      <PageHeader title="Email history" subtitle="Selection emails sent by Agent 21, with every delivery attempt." />
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card title="Email backend">
          {status.loading ? (
            <Spinner />
          ) : status.error ? (
            <LoadError message={status.error} onRetry={status.reload} />
          ) : status.data ? (
            <div className="space-y-2 text-sm">
              <p>Backend: <code className="rounded bg-slate-100 px-1">{status.data.backend}</code></p>
              {status.data.backend === 'log' && <Notice tone="warning">Emails are only logged, not delivered. Configure SMTP or the Gmail API to deliver real mail.</Notice>}
            </div>
          ) : null}
        </Card>
        <Card title="Emails by status" className="lg:col-span-2">
          {status.data && <CountList counts={status.data.counts} />}
        </Card>
      </div>

      {history.loading ? (
        <Spinner />
      ) : history.error ? (
        <LoadError message={history.error} onRetry={history.reload} />
      ) : !history.data?.length ? (
        <EmptyState title="No emails sent yet">Selection emails appear here after an authorized offer is sent.</EmptyState>
      ) : (
        <Table head={['Recipient', 'Subject', 'Status', 'Provider', 'Attempts', 'Sent', '']}>
          {history.data.map((e) => (
            <EmailRow key={e.id} e={e} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} />
          ))}
        </Table>
      )}
    </>
  )
}

function EmailRow({ e, open, onToggle }: { e: EmailRecord; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr>
        <Td>{e.to_email}</Td>
        <Td>
          <Link to={`/hr/offers/${e.offer_id}`} className="text-indigo-700 underline">{e.subject}</Link>
        </Td>
        <Td><StatusBadge status={e.status} /></Td>
        <Td>{e.provider}</Td>
        <Td>{e.attempts}</Td>
        <Td>{formatDate(e.sent_at ?? null, true)}</Td>
        <Td>
          <button type="button" className="text-sm underline" onClick={onToggle} aria-expanded={open}>
            {open ? 'Hide log' : `Log (${e.log.length})`}
          </button>
        </Td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="bg-slate-50 px-4 py-3">
            {e.log.length === 0 ? (
              <p className="text-sm text-slate-500">No delivery events recorded.</p>
            ) : (
              <ol className="space-y-1 text-sm">
                {e.log.map((l, i) => (
                  <li key={i} className="flex flex-wrap gap-2">
                    <span className="text-xs text-slate-500">{formatDate(l.at, true)}</span>
                    <StatusBadge status={l.event} />
                    {l.detail && <span className="text-slate-700">{l.detail}</span>}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-xs text-slate-500">Queued {formatDate(e.created_at, true)}</p>
          </td>
        </tr>
      )}
    </>
  )
}
