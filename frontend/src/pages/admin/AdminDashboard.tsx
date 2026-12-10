import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, ErrorAlert, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { AdminAnalytics, TrainingDashboard } from '../../types/admin'
import { CountList } from './adminUi'

const sum = (c: Record<string, number> | undefined) => Object.values(c ?? {}).reduce((a, b) => a + b, 0)

export default function AdminDashboard() {
  const analytics = useApi<AdminAnalytics>('/dashboard/analytics')
  const training = useApi<TrainingDashboard>('/training/dashboard')
  const a = analytics.data

  return (
    <>
      <PageHeader title="Admin dashboard" subtitle="Live aggregates of stored platform records." />
      {analytics.loading && <Spinner />}
      {analytics.error && <ErrorAlert message={analytics.error} onRetry={analytics.reload} />}
      {a && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Users" value={sum(a.users_by_role)} />
            <StatCard label="Jobs" value={sum(a.jobs)} />
            <StatCard label="Applications" value={sum(a.applications)} />
            <StatCard label="Resumes analysed" value={a.resumes_analyzed} />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Users by role"><CountList counts={a.users_by_role} /></Card>
            <Card title="Jobs by status"><CountList counts={a.jobs} /></Card>
            <Card title="Jobs by verification"><CountList counts={a.jobs_by_verification} /></Card>
            <Card title="Application pipeline"><CountList counts={a.applications} /></Card>
            <Card title="Agent workflows by status"><CountList counts={a.workflows} /></Card>
            <Card title="Emails by status"><CountList counts={a.emails} /></Card>
          </div>
          <Card title="Sign-ups in the last 30 days">
            {a.signups_last_30_days.length === 0 ? (
              <p className="text-sm text-slate-500">No sign-ups in the last 30 days.</p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={a.signups_last_30_days}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="count" name="Sign-ups" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      <Card
        className="mt-6"
        title="Agents and training"
        actions={<Link to="/admin/training" className="text-sm font-medium text-indigo-600 hover:underline">Open training dashboard</Link>}
      >
        {training.loading && <Spinner label="Loading training summary" />}
        {training.error && <ErrorAlert message={training.error} onRetry={training.reload} />}
        {training.data && (
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Agents" value={training.data.total_agents} />
            <StatCard label="Configured" value={training.data.configured_agents} />
            <StatCard label="Knowledge indexed" value={training.data.knowledge_indexed_agents} />
            <StatCard label="Deployed models" value={training.data.deployed_models} />
            <StatCard label="Benchmarks passed" value={training.data.evaluations_passed} />
            <StatCard label="Benchmarks failed" value={training.data.evaluations_failed} />
          </div>
        )}
      </Card>
    </>
  )
}
