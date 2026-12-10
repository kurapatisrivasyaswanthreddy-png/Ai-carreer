import { Card, EmptyState, ErrorAlert, Notice, PageHeader, Spinner, StatCard, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { DriftReport, TrainingDashboard, TrainingJobRow } from '../../types/admin'
import { CountList, JsonView, KV } from './adminUi'
import { label, metric } from './format'

const AGENT_STATUSES = [
  'not_configured', 'configured', 'knowledge_indexed', 'training_pending', 'training_running', 'training_completed',
  'evaluation_pending', 'evaluation_passed', 'evaluation_failed', 'deployed', 'retraining_required',
] as const

function Drift() {
  const mon = useApi<{ section_classifier_drift: DriftReport }>('/training/monitoring')
  const d = mon.data?.section_classifier_drift
  return (
    <Card title="Model drift monitoring (resume section classifier)">
      {mon.loading && <Spinner />}
      {mon.error && <ErrorAlert message={mon.error} onRetry={mon.reload} />}
      {d && (
        <>
          <KV
            items={[
              ['Status', <StatusBadge key="s" status={d.status} />],
              ['Drift detected', d.drift_detected ? <span key="d" className="text-rose-700">yes</span> : 'no'],
              ['Samples', d.samples != null ? (d.required != null ? `${d.samples} of ${d.required} required` : d.samples) : null],
              ['PSI', d.psi != null ? metric(d.psi) : null],
              ['PSI threshold', d.threshold != null ? metric(d.threshold) : null],
            ]}
          />
          <div className="mt-3"><JsonView value={d} summary="Full drift report" /></div>
        </>
      )}
    </Card>
  )
}

function Jobs() {
  const jobs = useApi<TrainingJobRow[]>('/training/jobs?limit=20')
  return (
    <Card title="Recent training jobs">
      {jobs.loading && <Spinner />}
      {jobs.error && <ErrorAlert message={jobs.error} onRetry={jobs.reload} />}
      {jobs.data && jobs.data.length === 0 && <EmptyState title="No training jobs yet">Start one from the Datasets page.</EmptyState>}
      {jobs.data && jobs.data.length > 0 && (
        <Table head={['Created', 'Model', 'Agent', 'Algorithm', 'Status', 'Validation macro F1', 'Runs']}>
          {jobs.data.map((j) => {
            const last = j.runs[j.runs.length - 1]
            return (
              <tr key={j.id}>
                <Td className="whitespace-nowrap">{formatDate(j.created_at, true)}</Td>
                <Td>{j.model_name}</Td>
                <Td className="font-mono text-xs">{j.agent_id}</Td>
                <Td>{j.algorithm}</Td>
                <Td>
                  <StatusBadge status={j.status} />
                  {j.error && <p className="mt-1 max-w-xs text-xs text-rose-700">{j.error}</p>}
                </Td>
                <Td>{metric(last?.validation_metrics.macro_f1)}</Td>
                <Td>{j.runs.length ? <JsonView value={j.runs} summary={`${j.runs.length} run(s)`} /> : '—'}</Td>
              </tr>
            )
          })}
        </Table>
      )}
    </Card>
  )
}

export default function TrainingDashboardPage() {
  const dash = useApi<TrainingDashboard>('/training/dashboard')
  const d = dash.data
  return (
    <>
      <PageHeader title="Training dashboard" subtitle="Agent readiness, training jobs, models and evaluations." />
      <Notice>
        Every status and count here is derived from stored records: each agent's instruction file, the knowledge index, training runs,
        model evaluations and benchmark results. Nothing is marked trained or deployed on the strength of a prompt alone.
      </Notice>
      <div className="mt-6 space-y-6">
        {dash.loading && <Spinner />}
        {dash.error && <ErrorAlert message={dash.error} onRetry={dash.reload} />}
        {d && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total agents" value={d.total_agents} />
              <StatCard label="Configured" value={d.configured_agents} hint="Instruction file present" />
              <StatCard label="Knowledge indexed" value={d.knowledge_indexed_agents} />
              <StatCard label="Current knowledge documents" value={d.knowledge_documents} />
              <StatCard label="Training jobs" value={d.training_jobs} hint={`${d.failed_training_jobs} failed`} />
              <StatCard label="Trained models" value={d.trained_models} hint={`${d.deployed_models} deployed`} />
              <StatCard label="Dataset versions" value={d.dataset_versions} />
              <StatCard label="Model versions" value={d.model_versions} />
              <StatCard label="Benchmarks passed" value={d.evaluations_passed} />
              <StatCard label="Benchmarks failed" value={d.evaluations_failed} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Agents by status">
                <Table head={['Status', 'Agents']}>
                  {AGENT_STATUSES.map((s) => (
                    <tr key={s}>
                      <Td><StatusBadge status={s} /></Td>
                      <Td>{d.status_counts[s] ?? 0}</Td>
                    </tr>
                  ))}
                </Table>
              </Card>
              <Card title="Training jobs by status"><CountList counts={d.training_jobs_by_status} empty="No training jobs yet." /></Card>
            </div>
            <Card title="Per-agent status">
              <Table head={['#', 'Agent', 'Stage', 'Status', 'Reason']}>
                {d.agents.map((a) => (
                  <tr key={a.id}>
                    <Td>{a.number}</Td>
                    <Td className="font-medium text-slate-900">{a.name}</Td>
                    <Td>{label(a.stage)}</Td>
                    <Td><StatusBadge status={a.status} /></Td>
                    <Td className="text-xs">{a.reason ?? '—'}</Td>
                  </tr>
                ))}
              </Table>
            </Card>
          </>
        )}
        <Drift />
        <Jobs />
      </div>
    </>
  )
}
