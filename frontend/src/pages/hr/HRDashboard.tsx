import { Link } from 'react-router'
import { Card, EmptyState, Notice, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { OFFER_STATUSES, STAFF_PIPELINE_ORDER, type HRAnalytics, type PendingSelection, type StaffDashboard } from '../../types/staff'
import { CountList, CountsChart, LoadError } from '../recruiter/staffUi'

const sum = (c: Record<string, number> | undefined) => Object.values(c ?? {}).reduce((a, b) => a + b, 0)

export default function HRDashboard() {
  const hr = useApi<HRAnalytics>('/hr/analytics')
  const dash = useApi<StaffDashboard>('/dashboard/analytics')
  const pending = useApi<PendingSelection[]>('/hr/selections/pending')

  const header = (
    <PageHeader
      title="HR dashboard"
      subtitle="Selections, offers and responses for your company."
      actions={
        <>
          <Link to="/hr/selections" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">Selection approval</Link>
          <Link to="/hr/offers" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Offers</Link>
        </>
      }
    />
  )
  const reload = () => {
    void hr.reload()
    void dash.reload()
    void pending.reload()
  }

  if (hr.loading || dash.loading || pending.loading) return <>{header}<Spinner /></>
  if (dash.data && dash.data.company === null) {
    return (
      <>
        {header}
        <EmptyState title="Your HR account is not linked to a company">Ask an administrator to link your account to your company.</EmptyState>
      </>
    )
  }
  const err = hr.error || dash.error || pending.error
  if (err) return <>{header}<LoadError message={err} onRetry={reload} /></>
  if (!hr.data || !dash.data || !pending.data) return header

  const a = hr.data
  const rate = a.offer_acceptance_rate
  const offersWaiting = (a.offers.draft ?? 0) + (a.offers.authorized ?? 0) + (a.offers.send_failed ?? 0)
  const pipelineView = Object.fromEntries(STAFF_PIPELINE_ORDER.map((k) => [k, a.pipeline[k] ?? 0]))

  return (
    <>
      {header}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending selections" value={pending.data.length} hint={<Link to="/hr/selections" className="underline">Review now</Link>} />
        <StatCard label="Offers needing action" value={offersWaiting} hint="Draft, authorized or failed to send" />
        <StatCard label="Offer acceptance rate" value={rate == null ? '—' : `${Math.round(rate * 1000) / 10}%`} hint={rate == null ? 'No offers sent yet' : 'Accepted ÷ sent (incl. answered/expired)'} />
        <StatCard label="Applications (30 days)" value={dash.data.applications_last_30_days ?? 0} hint={`${sum(dash.data.jobs)} jobs in total`} />
      </div>

      {offersWaiting > 0 && (
        <div className="mt-4">
          <Notice tone="warning">
            {offersWaiting} offer{offersWaiting === 1 ? '' : 's'} need{offersWaiting === 1 ? 's' : ''} HR action. <Link to="/hr/offers" className="font-medium underline">Open offer authorization</Link>.
          </Notice>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Pipeline">
          <CountsChart counts={pipelineView} order={STAFF_PIPELINE_ORDER} emptyText="No applications yet." />
        </Card>
        <Card title="Offers by status">
          <CountList counts={Object.fromEntries(OFFER_STATUSES.map((s) => [s, a.offers[s] ?? 0]))} order={OFFER_STATUSES} />
        </Card>
        <Card title="Selection decisions">
          <CountList counts={{ approved: a.selection_decisions.approved ?? 0, rejected: a.selection_decisions.rejected ?? 0 }} />
        </Card>
        <Card title="Awaiting your decision" actions={<Link to="/hr/selections" className="text-sm font-medium text-indigo-700">All</Link>}>
          {pending.data.length === 0 ? (
            <p className="text-sm text-slate-500">No candidates are waiting for a selection decision.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {pending.data.slice(0, 6).map((p) => (
                <li key={p.application_id} className="flex justify-between py-2">
                  <Link to={`/hr/candidates/${p.application_id}`} className="font-medium text-indigo-700 underline">{p.candidate_name}</Link>
                  <span className="text-slate-600">{p.job_title}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
