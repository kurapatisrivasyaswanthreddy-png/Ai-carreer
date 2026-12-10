import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, EmptyState, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { OFFER_STATUSES, label, type HRAnalytics, type StaffDashboard } from '../../types/staff'
import { CountsChart, LoadError } from '../recruiter/staffUi'

const FUNNEL = ['applied', 'under_review', 'shortlisted', 'interview', 'offered', 'offer_accepted'] as const
const PIE_COLORS: Record<string, string> = {
  draft: '#94a3b8', authorized: '#6366f1', sent: '#0ea5e9', send_failed: '#f97316', accepted: '#10b981', declined: '#e11d48', withdrawn: '#64748b', expired: '#f59e0b',
}

export default function RecruitmentAnalyticsPage() {
  const hr = useApi<HRAnalytics>('/hr/analytics')
  const dash = useApi<StaffDashboard>('/dashboard/analytics')
  const reload = () => {
    void hr.reload()
    void dash.reload()
  }

  const header = <PageHeader title="Recruitment analytics" subtitle="Live aggregates of your company's applications, selections and offers." />
  if (hr.loading || dash.loading) return <>{header}<Spinner /></>
  if (hr.error || dash.error) return <>{header}<LoadError message={(hr.error || dash.error) as string} onRetry={reload} /></>
  if (!hr.data || !dash.data) return header

  const a = hr.data
  const p = a.pipeline
  // Funnel: everyone who reached a stage or any later stage (offer outcomes count as having been offered).
  const reached = (stage: (typeof FUNNEL)[number]) => {
    const later: Record<string, string[]> = {
      applied: ['applied', 'under_review', 'shortlisted', 'interview', 'offered', 'offer_accepted', 'offer_declined', 'rejected', 'withdrawn'],
      under_review: ['under_review', 'shortlisted', 'interview', 'offered', 'offer_accepted', 'offer_declined'],
      shortlisted: ['shortlisted', 'interview', 'offered', 'offer_accepted', 'offer_declined'],
      interview: ['interview', 'offered', 'offer_accepted', 'offer_declined'],
      offered: ['offered', 'offer_accepted', 'offer_declined'],
      offer_accepted: ['offer_accepted'],
    }
    return later[stage].reduce((s, k) => s + (p[k] ?? 0), 0)
  }
  const funnel = FUNNEL.map((s) => ({ name: label(s), count: reached(s) }))
  const offerData = OFFER_STATUSES.map((s) => ({ name: label(s), key: s, value: a.offers[s] ?? 0 })).filter((d) => d.value > 0)
  const rate = a.offer_acceptance_rate
  const approved = a.selection_decisions.approved ?? 0
  const rejected = a.selection_decisions.rejected ?? 0
  const perJob = dash.data.applications_per_job ?? []

  return (
    <>
      {header}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Offer acceptance rate" value={rate == null ? '—' : `${Math.round(rate * 1000) / 10}%`} hint={rate == null ? 'No offers sent yet' : 'Accepted ÷ offers sent'} />
        <StatCard label="Selections approved" value={approved} hint={`${rejected} rejected by HR`} />
        <StatCard label="Applications (30 days)" value={dash.data.applications_last_30_days ?? 0} />
        <StatCard label="Offers created" value={Object.values(a.offers).reduce((x, y) => x + y, 0)} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Pipeline funnel">
          {funnel[0].count === 0 ? (
            <EmptyState title="No applications yet." />
          ) : (
            <div style={{ height: 280 }} role="img" aria-label={funnel.map((f) => `${f.name}: ${f.count}`).join(', ')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Reached stage" fill="#4f46e5" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">Each bar counts applications currently at that stage or a later one.</p>
        </Card>

        <Card title="Offers by status">
          {offerData.length === 0 ? (
            <EmptyState title="No offers yet." />
          ) : (
            <div style={{ height: 280 }} role="img" aria-label={offerData.map((d) => `${d.name}: ${d.value}`).join(', ')}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={offerData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2} label>
                    {offerData.map((d) => <Cell key={d.key} fill={PIE_COLORS[d.key] ?? '#94a3b8'} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Current pipeline by status">
          <CountsChart counts={p} order={['applied', 'under_review', 'shortlisted', 'interview', 'offered', 'offer_accepted', 'offer_declined', 'rejected', 'withdrawn']} emptyText="No applications yet." />
        </Card>

        <Card title="Applications per job">
          {perJob.length === 0 || perJob.every((j) => j.count === 0) ? (
            <EmptyState title="No applications yet." />
          ) : (
            <div style={{ height: 280 }} role="img" aria-label={perJob.map((j) => `${j.title}: ${j.count}`).join(', ')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={perJob} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="title" width={140} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Applications" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">Top 8 jobs. Counts include saved applications.</p>
        </Card>
      </div>
    </>
  )
}
