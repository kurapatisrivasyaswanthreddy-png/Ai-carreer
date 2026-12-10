import { useState } from 'react'
import { Button, Card, EmptyState, ErrorAlert, Field, inputClass, Notice, PageHeader, Spinner, Table, Td, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentRow, BenchmarkRow, Evaluations, Json, ModelEvaluationRow } from '../../types/admin'
import { JsonView, PassBadge } from './adminUi'
import { label, metric } from './format'

/** Resolve a dotted threshold key (e.g. "ranking.ndcg") inside a metrics object, like the backend does. */
function lookup(metrics: Record<string, Json>, key: string): Json | undefined {
  let cur: Json | undefined = metrics
  for (const part of key.split('.')) cur = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur[part] : undefined
  return cur
}

function ModelEvalCard({ e }: { e: ModelEvaluationRow }) {
  const rows: [string, number | null | undefined, number | null | undefined][] = [
    ['accuracy', e.metrics.accuracy, e.baseline_metrics.accuracy],
    ['macro_precision', e.metrics.macro_precision, undefined],
    ['macro_recall', e.metrics.macro_recall, undefined],
    ['macro_f1', e.metrics.macro_f1, e.baseline_metrics.macro_f1],
  ]
  const perLabel = e.metrics.per_label ? Object.entries(e.metrics.per_label) : []
  const perCols = perLabel.length ? Object.keys(perLabel[0][1]) : []
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-slate-900">
          {e.model} v{e.version} <span className="text-sm font-normal text-slate-500">· {e.split} split · n = {metric(e.metrics.n)} · {formatDate(e.created_at, true)}</span>
        </p>
        <PassBadge passed={e.passed} />
      </div>
      <Table head={['Metric', 'Model', 'Baseline', 'Threshold']}>
        {rows.map(([k, v, b]) => (
          <tr key={k}>
            <Td>{label(k)}</Td>
            <Td className="font-medium">{metric(v)}</Td>
            <Td>{metric(b)}</Td>
            <Td>{metric(e.thresholds[k])}</Td>
          </tr>
        ))}
      </Table>
      {perLabel.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Per-label metrics ({perLabel.length} labels)</summary>
          <div className="mt-2">
            <Table head={['Label', ...perCols.map(label)]}>
              {perLabel.map(([lab, m]) => (
                <tr key={lab}>
                  <Td>{lab}</Td>
                  {perCols.map((c) => <Td key={c}>{metric(m[c])}</Td>)}
                </tr>
              ))}
            </Table>
          </div>
        </details>
      )}
    </div>
  )
}

function BenchmarkCard({ latest, history, name }: { latest: BenchmarkRow; history: BenchmarkRow[]; name: string }) {
  const thresholdKeys = Object.keys(latest.thresholds)
  const otherScalars = Object.entries(latest.metrics).filter(([k, v]) => !thresholdKeys.includes(k) && (typeof v === 'number' || typeof v === 'boolean'))
  const nested = Object.fromEntries(Object.entries(latest.metrics).filter(([, v]) => v !== null && typeof v === 'object'))
  const note = latest.details?.note
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium text-slate-900">{name}</p>
          <p className="text-xs text-slate-500">
            Suite {label(latest.suite)} (v{latest.suite_version}) · {latest.case_count} cases · {formatDate(latest.created_at, true)}
          </p>
        </div>
        <PassBadge passed={latest.passed} />
      </div>
      <Table head={['Metric', 'Value', 'Threshold', 'Met']}>
        {thresholdKeys.map((k) => {
          const v = lookup(latest.metrics, k)
          const thr = latest.thresholds[k]
          return (
            <tr key={k}>
              <Td>{label(k)}</Td>
              <Td className="font-medium">{metric(v)}</Td>
              <Td>≥ {metric(thr)}</Td>
              <Td><PassBadge passed={typeof v === 'number' ? v >= thr : null} nullLabel="missing" /></Td>
            </tr>
          )
        })}
        {otherScalars.map(([k, v]) => (
          <tr key={k}>
            <Td>{label(k)}</Td>
            <Td className="font-medium">{metric(v)}</Td>
            <Td>—</Td>
            <Td>—</Td>
          </tr>
        ))}
      </Table>
      {typeof note === 'string' && <p className="mt-2 text-sm text-slate-600">Note: {note}</p>}
      <div className="mt-3 space-y-2">
        {Object.keys(nested).length > 0 && <JsonView value={nested} summary="Detailed metrics" />}
        {latest.details && <JsonView value={latest.details} summary="Run details" />}
        {history.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium text-slate-700">History ({history.length} earlier runs)</summary>
            <ul className="mt-2 space-y-1 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex items-center gap-2">
                  <PassBadge passed={h.passed} /> {formatDate(h.created_at, true)} · {h.case_count} cases
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  )
}

export default function BenchmarksPage() {
  const ev = useApi<Evaluations>('/training/evaluations')
  const agents = useApi<AgentRow[]>('/agents')
  const [agentId, setAgentId] = useState('')
  const [lastRun, setLastRun] = useState<{ agent_id: string; passed: boolean }[] | null>(null)
  const run = useAction(async (id: string | null) => {
    const { data } = await api.post<{ agent_id: string; passed: boolean }[]>(`/training/benchmarks/run${id ? `?agent_id=${encodeURIComponent(id)}` : ''}`)
    setLastRun(data)
    await ev.reload()
  })
  const names = Object.fromEntries((agents.data ?? []).map((a) => [a.id, `${a.number}. ${a.name}`]))

  // API returns newest first, so the first row per agent is the latest.
  const byAgent = new Map<string, BenchmarkRow[]>()
  for (const b of ev.data?.benchmarks ?? []) byAgent.set(b.agent_id, [...(byAgent.get(b.agent_id) ?? []), b])
  const groups = [...byAgent.entries()].sort((a, b) => a[0].localeCompare(b[0]))

  return (
    <>
      <PageHeader title="Benchmarks and evaluations" subtitle="Results of executing benchmark suites and model evaluations." />
      <Notice>Every number on this page comes from a stored evaluation or benchmark run. Suites execute real cases; nothing is estimated.</Notice>
      <div className="mt-6 space-y-6">
        <Card title="Run benchmarks">
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run.run(agentId || null) }}>
            <Field label="Agent">
              <select className={inputClass} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                <option value="">All agents with a suite</option>
                {(agents.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.number}. {a.name}</option>)}
              </select>
            </Field>
            <Button type="submit" loading={run.pending}>{agentId ? 'Run suite' : 'Run all suites'}</Button>
          </form>
          {run.pending && <p className="mt-2 text-sm text-slate-500">Running suites can take a minute.</p>}
          {run.error && <div className="mt-3"><ErrorAlert message={run.error} /></div>}
          {lastRun && (
            <p role="status" className="mt-3 text-sm text-slate-700">
              Ran {lastRun.length} suite(s): {lastRun.filter((r) => r.passed).length} passed, {lastRun.filter((r) => !r.passed).length} failed.
            </p>
          )}
        </Card>

        {ev.loading && !ev.data && <Spinner />}
        {ev.error && <ErrorAlert message={ev.error} onRetry={ev.reload} />}
        {ev.data && (
          <>
            <Card title="Agent benchmarks (latest per agent)">
              {groups.length === 0 ? (
                <EmptyState title="No benchmark results yet">Run the suites above to record results.</EmptyState>
              ) : (
                <div className="grid gap-4 xl:grid-cols-2">
                  {groups.map(([aid, rows]) => <BenchmarkCard key={aid} latest={rows[0]} history={rows.slice(1)} name={names[aid] ?? aid} />)}
                </div>
              )}
            </Card>
            <Card title="Model evaluations">
              {ev.data.model_evaluations.length === 0 ? (
                <EmptyState title="No model evaluations yet">Evaluations are recorded when a training job completes.</EmptyState>
              ) : (
                <div className="space-y-4">{ev.data.model_evaluations.map((e) => <ModelEvalCard key={e.id} e={e} />)}</div>
              )}
            </Card>
          </>
        )}
      </div>
    </>
  )
}
