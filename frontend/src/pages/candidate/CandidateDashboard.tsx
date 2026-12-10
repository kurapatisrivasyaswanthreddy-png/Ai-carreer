import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, EmptyState, ErrorAlert, PageHeader, ScoreBar, Spinner, StatCard, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import type { CandidateDashboardData } from '../../types/candidate'
import { APPLICATION_STATUSES } from '../../types/api'
import { humanize } from './format'

const NEXT_STEP_LINKS: Record<string, string> = {
  'Analyse a resume': '/candidate/resume',
  'Generate career recommendations': '/candidate/career',
  'Run job matching': '/candidate/matching',
  'Create a learning roadmap': '/candidate/roadmap',
  'Complete a mock interview': '/candidate/interview',
}

function TrendChart({ data, yMax, label }: { data: { x: string; y: number }[]; yMax: number; label: string }) {
  return (
    <div className="h-56" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="x" tick={{ fontSize: 11 }} />
          <YAxis domain={[0, yMax]} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Line type="monotone" dataKey="y" name="Score" stroke="#4f46e5" strokeWidth={2} dot />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function CandidateDashboard() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi<CandidateDashboardData>('/dashboard/analytics')
  const header = <PageHeader title={user ? `Welcome, ${user.full_name}` : 'Your career dashboard'} subtitle="Every number here is computed from your own stored records." />

  if (loading && !data) return <>{header}<Spinner label="Loading dashboard" /></>
  if (error) return <>{header}<ErrorAlert message={error} onRetry={reload} /></>
  if (!data || data.role !== 'candidate') return <>{header}<EmptyState title="No dashboard data available" /></>

  const { readiness } = data
  const totalApps = Object.values(data.applications).reduce((a, b) => a + b, 0)

  return (
    <div className="space-y-6">
      {header}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Career readiness" value={`${readiness.score} / 100`} hint={`Computed ${formatDate(readiness.computed_at, true)}`} />
        <StatCard label="Skills on profile" value={data.skill_count} />
        <StatCard label="Applications" value={totalApps} />
        <StatCard
          label="Learning progress"
          value={data.learning ? `${data.learning.percent}%` : '—'}
          hint={data.learning ? `${data.learning.tasks_completed}/${data.learning.tasks_total} tasks · ${data.learning.target_role}` : 'No active roadmap'}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Career readiness">
          <div className="space-y-3">
            {readiness.components.map((c) => (
              <div key={c.name}>
                <ScoreBar label={`${humanize(c.name)} (weight ${Math.round(c.weight * 100)}%)`} value={Math.round(c.value * 1000) / 10} />
                <p className="mt-0.5 text-xs text-slate-500">Contributes {c.contribution} points</p>
              </div>
            ))}
          </div>
          {readiness.missing_inputs.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-medium text-slate-800">Next steps (missing inputs score 0)</p>
              <ul className="mt-2 space-y-1">
                {readiness.missing_inputs.map((m) => (
                  <li key={m}>
                    <Link to={NEXT_STEP_LINKS[m] ?? '/candidate'} className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline">
                      {m} <ArrowRight className="size-3" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500">{readiness.disclaimer}</p>
        </Card>

        <Card title="Resume score history">
          {data.resume_scores.length === 0 ? (
            <EmptyState title="No analysed resumes yet">
              <Link to="/candidate/resume" className="text-indigo-600 hover:underline">Upload a resume</Link> to see your score.
            </EmptyState>
          ) : (
            <TrendChart label="Resume score by version" yMax={100} data={data.resume_scores.map((r) => ({ x: `v${r.version} · ${formatDate(r.at)}`, y: r.score }))} />
          )}
        </Card>

        <Card title="Top job matches" actions={<Link to="/candidate/matching" className="text-sm text-indigo-600 hover:underline">All matches</Link>}>
          {data.top_matches.length === 0 ? (
            <EmptyState title="No matches yet">
              <Link to="/candidate/matching" className="text-indigo-600 hover:underline">Run job matching</Link> after uploading a resume.
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {data.top_matches.map((m) => (
                <li key={m.job_id}>
                  <Link to={`/candidate/jobs/${m.job_id}`} className="text-sm font-medium text-slate-900 hover:text-indigo-600">
                    {m.title} <span className="font-normal text-slate-500">· {m.company}</span>
                  </Link>
                  <ScoreBar value={m.score} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Career recommendations" actions={<Link to="/candidate/career" className="text-sm text-indigo-600 hover:underline">Details</Link>}>
          {data.career_recommendations.length === 0 ? (
            <EmptyState title="No recommendations yet">
              <Link to="/candidate/career" className="text-indigo-600 hover:underline">Generate career recommendations</Link>.
            </EmptyState>
          ) : (
            <div className="space-y-3">
              {data.career_recommendations.map((r) => (
                <ScoreBar key={r.career_path} label={r.career_path} value={r.fit_score} />
              ))}
            </div>
          )}
        </Card>

        <Card title="Interview score trend">
          {data.interview_scores.length === 0 ? (
            <EmptyState title="No scored mock interviews">
              <Link to="/candidate/interview" className="text-indigo-600 hover:underline">Practise a mock interview</Link>.
            </EmptyState>
          ) : (
            <TrendChart label="Mock interview overall score (0–10)" yMax={10} data={data.interview_scores.map((s) => ({ x: formatDate(s.at), y: s.score }))} />
          )}
        </Card>

        <Card title="Application pipeline" actions={<Link to="/candidate/applications" className="text-sm text-indigo-600 hover:underline">Tracker</Link>}>
          {totalApps === 0 ? (
            <EmptyState title="No applications yet">
              <Link to="/candidate/jobs" className="text-indigo-600 hover:underline">Browse jobs</Link> to apply or save some.
            </EmptyState>
          ) : (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {APPLICATION_STATUSES.map((s) => (
                <div key={s} className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-xs text-slate-500">{humanize(s)}</dt>
                  <dd className="text-lg font-semibold text-slate-900">{data.applications[s] ?? 0}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>
    </div>
  )
}
