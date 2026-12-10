import { Link } from 'react-router'
import { Card, PageHeader, Spinner, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { STAFF_PIPELINE_ORDER, applicationPath, label, type PipelineSummary, type StaffApplicationList } from '../../types/staff'
import { CountList, LoadError } from './staffUi'

export default function PipelinePage() {
  const { user } = useAuth()
  const summary = useApi<PipelineSummary>('/recruiter/pipeline')
  const apps = useApi<StaffApplicationList>('/recruiter/applications?limit=100')

  const reload = () => {
    void summary.reload()
    void apps.reload()
  }

  const header = <PageHeader title="Pipeline" subtitle="Applications by stage. Counts are company-wide; cards show the 100 most recently updated applications." />
  if (summary.loading || apps.loading) return <>{header}<Spinner /></>
  if (summary.error || apps.error) return <>{header}<LoadError message={(summary.error || apps.error) as string} onRetry={reload} /></>
  if (!summary.data || !apps.data) return header

  const counts = summary.data.applications
  const items = apps.data.items

  return (
    <>
      {header}
      <div className="flex gap-4 overflow-x-auto pb-4" role="list" aria-label="Pipeline stages">
        {STAFF_PIPELINE_ORDER.map((s) => {
          const cards = items.filter((a) => a.status === s)
          const total = counts[s] ?? 0
          return (
            <section key={s} role="listitem" aria-label={`${label(s)}: ${total}`} className="flex w-64 shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-50">
              <header className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
                <h2 className="text-sm font-semibold text-slate-800">{label(s)}</h2>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">{total}</span>
              </header>
              <ul className="flex-1 space-y-2 p-2">
                {cards.length === 0 && <li className="px-1 py-3 text-center text-xs text-slate-500">{total > 0 ? 'Older applications not shown' : 'Empty'}</li>}
                {cards.map((a) => (
                  <li key={a.id}>
                    <Link to={applicationPath(user?.role, a.id)} className="block rounded-lg border border-slate-200 bg-white p-2 text-sm shadow-sm hover:border-indigo-300">
                      <p className="font-medium text-slate-900">{a.candidate_name}</p>
                      <p className="text-xs text-slate-600">{a.job?.title ?? '—'}</p>
                      <p className="mt-1 text-xs text-slate-400">Updated {formatDate(a.last_activity_at ?? a.created_at)}</p>
                    </Link>
                  </li>
                ))}
                {cards.length > 0 && total > cards.length && (
                  <li className="text-center text-xs text-slate-500">
                    <Link to={`/recruiter/applicants?status_filter=${s}`} className="underline">+{total - cards.length} more</Link>
                  </li>
                )}
              </ul>
            </section>
          )
        })}
      </div>
      <Card title="Jobs by status" className="mt-4">
        <CountList counts={summary.data.jobs} order={['open', 'draft', 'closed', 'removed']} />
      </Card>
    </>
  )
}
