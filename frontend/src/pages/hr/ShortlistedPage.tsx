import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, PageHeader, Spinner, StatusBadge, Table, Td, cx, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { label, type StaffApplicationList, type StaffInterview } from '../../types/staff'
import { LoadError } from '../recruiter/staffUi'

const TABS = ['shortlisted', 'interview'] as const

export default function ShortlistedPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('shortlisted')
  const apps = useApi<StaffApplicationList>(`/recruiter/applications?status_filter=${tab}&limit=100`)
  const interviews = useApi<StaffInterview[]>('/recruiter/interviews')

  const reload = () => {
    void apps.reload()
    void interviews.reload()
  }
  const byApp = new Map<string, StaffInterview[]>()
  for (const iv of interviews.data ?? []) byApp.set(iv.application_id, [...(byApp.get(iv.application_id) ?? []), iv])

  return (
    <>
      <PageHeader
        title="Shortlisted candidates"
        subtitle={<>Candidates ready for interviews or an HR selection decision. Make decisions in <Link to="/hr/selections" className="font-medium text-indigo-700 underline">Selection approval</Link>.</>}
      />
      <div className="mb-4 flex gap-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cx('rounded-full px-3 py-1 text-sm font-medium ring-1', tab === t ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-300')}
          >
            {label(t)} · {apps.data?.pipeline[t] ?? '…'}
          </button>
        ))}
      </div>
      {apps.loading || interviews.loading ? (
        <Spinner />
      ) : apps.error || interviews.error ? (
        <LoadError message={(apps.error || interviews.error) as string} onRetry={reload} />
      ) : !apps.data?.items.length ? (
        <EmptyState title={`No candidates at “${label(tab)}”`} />
      ) : (
        <Table head={['Candidate', 'Job', 'Status', 'Interviews', 'Last activity', '']}>
          {apps.data.items.map((a) => {
            const ivs = byApp.get(a.id) ?? []
            return (
              <tr key={a.id}>
                <Td className="font-medium text-slate-900">{a.candidate_name}</Td>
                <Td>{a.job?.title ?? '—'}</Td>
                <Td><StatusBadge status={a.status} /></Td>
                <Td>
                  {ivs.length === 0 ? (
                    <span className="text-slate-500">None scheduled</span>
                  ) : (
                    <ul className="space-y-1">
                      {ivs.map((iv) => (
                        <li key={iv.id} className="flex flex-wrap items-center gap-1 text-xs">
                          <span className="font-medium">{iv.round_name}</span>
                          <StatusBadge status={iv.status} />
                          {iv.rating != null && <span>{iv.rating}/5</span>}
                          {iv.recommendation && <span className="text-slate-500">{label(iv.recommendation)}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </Td>
                <Td>{formatDate(a.last_activity_at)}</Td>
                <Td>
                  <Link to={`/hr/candidates/${a.id}`} className="text-sm font-medium text-indigo-700 underline">Details<span className="sr-only"> for {a.candidate_name}</span></Link>
                </Td>
              </tr>
            )
          })}
        </Table>
      )}
    </>
  )
}
