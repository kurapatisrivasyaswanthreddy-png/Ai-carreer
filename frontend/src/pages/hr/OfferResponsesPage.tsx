import { Link } from 'react-router'
import { EmptyState, PageHeader, Spinner, StatCard, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { Offer } from '../../types/api'
import { formatDay } from '../../types/staff'
import { LoadError } from '../recruiter/staffUi'

const ANSWERED = ['accepted', 'declined', 'expired']

export default function OfferResponsesPage() {
  const { data, error, loading, reload } = useApi<Offer[]>('/offers?limit=100')
  const rows = (data ?? []).filter((o) => ANSWERED.includes(o.status))
  const count = (s: string) => rows.filter((o) => o.status === s).length
  const awaiting = (data ?? []).filter((o) => o.status === 'sent').length

  return (
    <>
      <PageHeader title="Offer responses" subtitle="Candidate decisions on sent offers." />
      {loading ? (
        <Spinner />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-4">
            <StatCard label="Accepted" value={count('accepted')} />
            <StatCard label="Declined" value={count('declined')} />
            <StatCard label="Expired" value={count('expired')} />
            <StatCard label="Awaiting response" value={awaiting} />
          </div>
          {rows.length === 0 ? (
            <EmptyState title="No responses yet">Accepted, declined and expired offers appear here.</EmptyState>
          ) : (
            <Table head={['Candidate', 'Position', 'Decision', 'Response deadline', 'Joining date', 'Sent', '']}>
              {rows.map((o) => (
                <tr key={o.id}>
                  <Td className="font-medium text-slate-900">
                    {o.candidate_name ?? 'Candidate'}
                    <p className="text-xs font-normal text-slate-500">{o.job_title}</p>
                  </Td>
                  <Td>{o.designation}</Td>
                  <Td><StatusBadge status={o.status} /></Td>
                  <Td>{formatDay(o.response_deadline)}</Td>
                  <Td>{formatDay(o.joining_date)}</Td>
                  <Td>{formatDate(o.sent_at)}</Td>
                  <Td>
                    <Link to={`/hr/offers/${o.id}`} className="text-sm font-medium text-indigo-700 underline">Details<span className="sr-only"> for {o.candidate_name}</span></Link>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-2 text-xs text-slate-500">Decline reasons and response times are shown on each offer's detail page.</p>
        </>
      )}
    </>
  )
}
