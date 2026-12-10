import { Link } from 'react-router'
import { EmptyState, ErrorAlert, PageHeader, Spinner, StatusBadge, Table, Td, formatDate, formatMoney } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { Offer } from '../../types/api'

export default function OffersPage() {
  const { data, error, loading, reload } = useApi<Offer[]>('/offers?limit=100')

  return (
    <div className="space-y-6">
      <PageHeader title="Offers" subtitle="Offer letters sent to you after HR authorisation." />
      {loading && !data ? <Spinner label="Loading offers" /> : error ? <ErrorAlert message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState title="No offers yet">Offers appear here once an employer has authorised and sent one.</EmptyState>
      ) : (
        <Table head={['Role', 'Company', 'Salary', 'Joining date', 'Respond by', 'Status', '']}>
          {data.map((o) => (
            <tr key={o.id}>
              <Td className="font-medium">{o.designation}{o.job_title && o.job_title !== o.designation && <p className="text-xs text-slate-500">{o.job_title}</p>}</Td>
              <Td>{o.company_name ?? '—'}</Td>
              <Td>{formatMoney(o.salary_amount, o.salary_currency)} / {o.salary_period === 'annual' ? 'year' : 'month'}</Td>
              <Td>{formatDate(o.joining_date)}</Td>
              <Td>{formatDate(o.response_deadline)}</Td>
              <Td><StatusBadge status={o.status} /></Td>
              <Td><Link to={`/candidate/offers/${o.id}`} className="text-indigo-600 hover:underline">View offer</Link></Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  )
}
