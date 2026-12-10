import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, Notice, PageHeader, Spinner, StatusBadge, Table, Td, cx, formatDate, formatMoney } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { Offer } from '../../types/api'
import { OFFER_STATUSES, formatDay, label } from '../../types/staff'
import { LoadError } from '../recruiter/staffUi'
import { OfferActions } from './OfferActions'

export default function OfferAuthorizationPage() {
  const { data, error, loading, reload } = useApi<Offer[]>('/offers?limit=100')
  const [filter, setFilter] = useState<string>('')

  const counts: Record<string, number> = {}
  for (const o of data ?? []) counts[o.status] = (counts[o.status] ?? 0) + 1
  const rows = (data ?? []).filter((o) => !filter || o.status === filter)

  return (
    <>
      <PageHeader
        title="Offers"
        subtitle="Authorize drafts, send selection emails and track every offer."
        actions={
          <Link to="/hr/offers/new" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
            <Plus className="size-4" aria-hidden /> Generate offer
          </Link>
        }
      />
      <div className="mb-4">
        <Notice>
          Two human gates protect every offer: an HR selection approval before drafting, and HR authorization before Agent 21 sends the selection email.
        </Notice>
      </div>
      {data && data.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter by status">
          {['', ...OFFER_STATUSES].map((s) => (
            <button
              key={s || 'all'}
              type="button"
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
              className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1', filter === s ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300')}
            >
              {s ? label(s) : 'All'} · {s ? counts[s] ?? 0 : data.length}
            </button>
          ))}
        </div>
      )}
      {loading ? (
        <Spinner />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !data?.length ? (
        <EmptyState title="No offers yet">Generate an offer for an approved selection to get started.</EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState title={`No offers with status “${label(filter)}”`} />
      ) : (
        <Table head={['Candidate', 'Position', 'Salary', 'Respond by', 'Status', 'Created', 'Actions']}>
          {rows.map((o) => (
            <tr key={o.id}>
              <Td>
                <Link to={`/hr/offers/${o.id}`} className="font-medium text-indigo-700 underline">{o.candidate_name ?? 'Candidate'}</Link>
                <p className="text-xs text-slate-500">{o.job_title}</p>
              </Td>
              <Td>{o.designation}</Td>
              <Td>{formatMoney(o.salary_amount, o.salary_currency)} / {o.salary_period === 'annual' ? 'yr' : 'mo'}</Td>
              <Td>{formatDay(o.response_deadline)}</Td>
              <Td><StatusBadge status={o.status} /></Td>
              <Td>{formatDate(o.created_at)}</Td>
              <Td className="min-w-[14rem]">
                <OfferActions offerId={o.id} status={o.status} candidateName={o.candidate_name} onChanged={() => void reload()} compact />
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {data && data.length === 100 && <p className="mt-2 text-xs text-slate-500">Showing the 100 most recent offers.</p>}
    </>
  )
}
