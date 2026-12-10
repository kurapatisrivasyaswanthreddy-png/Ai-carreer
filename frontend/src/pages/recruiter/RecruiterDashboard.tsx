import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, EmptyState, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { STAFF_PIPELINE_ORDER, type StaffDashboard } from '../../types/staff'
import { CountList, CountsChart, LoadError } from './staffUi'

const sum = (c: Record<string, number> | undefined) => Object.values(c ?? {}).reduce((a, b) => a + b, 0)

export default function RecruiterDashboard() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi<StaffDashboard>('/dashboard/analytics')

  const header = (
    <PageHeader
      title="Recruiter dashboard"
      subtitle={user ? `Signed in as ${user.full_name}` : undefined}
      actions={
        <>
          <Link to="/recruiter/jobs" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
            Manage jobs
          </Link>
          <Link to="/recruiter/applicants" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            Applicants
          </Link>
        </>
      }
    />
  )

  if (loading) return <>{header}<Spinner /></>
  if (error) return <>{header}<LoadError message={error} onRetry={reload} /></>
  if (!data) return header

  if (data.company === null || !data.pipeline) {
    return (
      <>
        {header}
        <EmptyState title="Set up your company first">
          Jobs, applicants and analytics are scoped to your company.{' '}
          <Link to="/recruiter/company" className="font-medium text-indigo-700 underline">
            Create or update the company profile
          </Link>
          .
        </EmptyState>
      </>
    )
  }

  const pipeline = data.pipeline
  const activeApplicants = sum(pipeline) - (pipeline.saved ?? 0)
  const openJobs = data.jobs?.open ?? 0
  const perJob = data.applications_per_job ?? []
  const pipelineView = Object.fromEntries(STAFF_PIPELINE_ORDER.map((k) => [k, pipeline[k] ?? 0]))

  return (
    <>
      {header}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Open jobs" value={openJobs} hint={`${sum(data.jobs)} jobs in total`} />
        <StatCard label="Applications" value={activeApplicants} hint="All submitted applications" />
        <StatCard label="Last 30 days" value={data.applications_last_30_days ?? 0} hint="New applications" />
        <StatCard label="Offers" value={sum(data.offers)} hint={`${data.offers?.accepted ?? 0} accepted`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Application pipeline" actions={<Link to="/recruiter/pipeline" className="text-sm font-medium text-indigo-700">Open pipeline</Link>}>
          <CountsChart counts={pipelineView} order={STAFF_PIPELINE_ORDER} emptyText="No applications yet." />
        </Card>
        <Card title="Applications per job">
          {perJob.length === 0 || perJob.every((j) => j.count === 0) ? (
            <EmptyState title="No applications yet." />
          ) : (
            <div style={{ height: 240 }} role="img" aria-label={perJob.map((j) => `${j.title}: ${j.count}`).join(', ')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={perJob} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="title" width={140} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Applications" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
        <Card title="Jobs by status">
          <CountList counts={data.jobs} order={['open', 'draft', 'closed', 'removed']} />
        </Card>
        <Card title="Offers by status">
          <CountList counts={data.offers} />
        </Card>
      </div>
    </>
  )
}
