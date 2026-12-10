import { BellRing, ChevronDown, ChevronRight } from 'lucide-react'
import { Fragment, useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, PageHeader, Spinner, StatCard, StatusBadge, Table, Td, cx, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import { APPLICATION_STATUSES, type AgentResponse, type Application } from '../../types/api'
import type { ApplicationList, TrackingInsights } from '../../types/candidate'
import { AgentMeta, AgentWorking } from './AgentMeta'
import { ApplicationDetail } from './ApplicationDetail'
import { humanize, pct } from './format'

export default function ApplicationTrackerPage() {
  const list = useApi<ApplicationList>('/applications?limit=100')
  const [filter, setFilter] = useState<string>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [insights, setInsights] = useState<AgentResponse<TrackingInsights> | null>(null)
  const runInsights = useAction(async () => (await api.get<AgentResponse<TrackingInsights>>('/applications/insights')).data)

  const onChanged = (a: Application) => {
    if (list.data) list.setData({ ...list.data, items: list.data.items.map((x) => (x.id === a.id ? { ...x, ...a } : x)) })
    void list.reload()
  }

  if (list.loading && !list.data) return <Spinner label="Loading applications" />
  if (list.error || !list.data) return <ErrorAlert message={list.error ?? 'Could not load applications.'} onRetry={list.reload} />

  const { items, pipeline, reminders } = list.data
  const due = new Set(reminders.follow_ups_due)
  const inactive = new Set(reminders.inactive_30_days)
  const shown = filter === 'all' ? items : items.filter((a) => a.status === filter)
  const total = Object.values(pipeline).reduce((a, b) => a + b, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Application tracker"
        subtitle="Track every application, its status history, your notes and follow-ups."
        actions={<Button variant="secondary" loading={runInsights.pending} onClick={async () => setInsights((await runInsights.run()) ?? null)}>Get insights</Button>}
      />

      {runInsights.pending && <AgentWorking label="The Application Tracking agent is analysing your pipeline…" />}
      {runInsights.error && <ErrorAlert message={runInsights.error} />}
      {insights && (
        <Card title="Insights">
          <div className="grid gap-4 sm:grid-cols-4">
            <StatCard label="Total" value={insights.result.total} />
            <StatCard label="Response rate" value={pct(insights.result.response_rate)} hint="Submitted applications that moved past 'applied'" />
            <StatCard label="Follow-ups due" value={insights.result.follow_ups_due.length} />
            <StatCard label="Upcoming interviews" value={insights.result.upcoming_interviews} />
          </div>
          <div className="mt-3"><AgentMeta response={insights} /></div>
        </Card>
      )}

      {(due.size > 0 || inactive.size > 0) && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <BellRing className="mt-0.5 size-4" aria-hidden />
          <span>{due.size > 0 && `${due.size} follow-up reminder(s) due. `}{inactive.size > 0 && `${inactive.size} application(s) inactive for 30+ days.`}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
        {(['all', ...APPLICATION_STATUSES] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={filter === s} onClick={() => setFilter(s)}
            className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset', filter === s ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}>
            {s === 'all' ? 'All' : humanize(s)} ({s === 'all' ? total : pipeline[s] ?? 0})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <EmptyState title={filter === 'all' ? 'No applications yet' : `No applications with status “${humanize(filter)}”`}>
          <Link to="/candidate/jobs" className="text-indigo-600 hover:underline">Browse jobs</Link>
        </EmptyState>
      ) : (
        <Table head={['', 'Job', 'Status', 'Applied', 'Last activity', 'Follow-up']}>
          {shown.map((a) => (
            <Fragment key={a.id}>
              <tr className={cx(open === a.id && 'bg-slate-50')}>
                <Td>
                  <button type="button" aria-expanded={open === a.id} aria-label={open === a.id ? 'Collapse' : 'Expand details'} onClick={() => setOpen(open === a.id ? null : a.id)}>
                    {open === a.id ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
                  </button>
                </Td>
                <Td>
                  <Link to={`/candidate/jobs/${a.job_id}`} className="font-medium text-slate-900 hover:text-indigo-600">{a.job?.title ?? 'Job'}</Link>
                  <p className="text-xs text-slate-500">{a.job?.company_name}{a.job?.location && ` · ${a.job.location}`}{a.job && a.job.status !== 'open' && ` · job ${a.job.status}`}</p>
                </Td>
                <Td><StatusBadge status={a.status} /></Td>
                <Td>{formatDate(a.applied_at)}</Td>
                <Td>{formatDate(a.last_activity_at)}{inactive.has(a.id) && <> <Badge color="amber">inactive</Badge></>}</Td>
                <Td>{formatDate(a.follow_up_at)}{due.has(a.id) && <> <Badge color="red">due</Badge></>}</Td>
              </tr>
              {open === a.id && (
                <tr><td colSpan={6} className="p-0"><ApplicationDetail id={a.id} onChanged={onChanged} /></td></tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}
    </div>
  )
}
