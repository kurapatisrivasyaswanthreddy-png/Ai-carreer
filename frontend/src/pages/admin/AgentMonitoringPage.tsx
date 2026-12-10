import { useCallback, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, Card, EmptyState, ErrorAlert, inputClass, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { AgentErrorRow, AgentMetrics, AgentRow, AgentSchema, AgentStage } from '../../types/admin'
import { CountList, Drawer, JsonView, KV } from './adminUi'
import { label, ms, pct, shortSha } from './format'

const STAGES: { stage: AgentStage; title: string }[] = [
  { stage: 'departmental', title: 'Departmental agents' },
  { stage: 'validation', title: 'Validation agents' },
  { stage: 'specialist', title: 'Specialist agents' },
  { stage: 'chief', title: 'Chief orchestrator' },
  { stage: 'communication', title: 'Communication agent' },
]

function AgentDrawer({ agent, onClose }: { agent: AgentRow; onClose: () => void }) {
  const schema = useApi<AgentSchema>(`/agents/${agent.id}/schema`)
  const s = schema.data
  return (
    <Drawer title={`${agent.number}. ${agent.name}`} onClose={onClose}>
      <div className="space-y-5">
        <KV
          items={[
            ['ID', <span key="id" className="font-mono text-xs">{agent.id}</span>],
            ['Stage', agent.stage],
            ['Status', <StatusBadge key="st" status={agent.status} />],
            ['Status reason', agent.status_reason],
            ['Instruction file', agent.instruction_path ? <span className="font-mono text-xs">{agent.instruction_path}</span> : null],
            ['Instruction SHA-256', <span key="sha" className="font-mono text-xs">{shortSha(agent.instruction_sha256)}</span>],
          ]}
        />
        {schema.loading && <Spinner label="Loading schema" />}
        {schema.error && <ErrorAlert message={schema.error} onRetry={schema.reload} />}
        {s && (
          <>
            <p className="text-sm text-slate-700">{s.description}</p>
            <KV
              items={[
                ['Requires ML model', s.requires_ml_model ? 'yes' : 'no'],
                ['Timeout', `${s.timeout_seconds} s`],
                ['Max attempts', s.max_attempts],
              ]}
            />
            <section>
              <h3 className="mb-1 text-sm font-semibold text-slate-900">Responsibilities</h3>
              {s.responsibilities.length ? (
                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{s.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
              ) : <p className="text-sm text-slate-500">None listed.</p>}
            </section>
            <section className="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="mb-1 text-sm font-semibold text-slate-900">Tools</h3>
                <div className="flex flex-wrap gap-1">{s.tools.length ? s.tools.map((t) => <Badge key={t}>{t}</Badge>) : <span className="text-sm text-slate-500">None</span>}</div>
              </div>
              <div>
                <h3 className="mb-1 text-sm font-semibold text-slate-900">Knowledge domains</h3>
                <div className="flex flex-wrap gap-1">{s.knowledge_domains.length ? s.knowledge_domains.map((t) => <Badge key={t} color="blue">{t}</Badge>) : <span className="text-sm text-slate-500">None</span>}</div>
              </div>
            </section>
            <JsonView value={s.input_schema} summary="Input JSON schema" />
            <JsonView value={s.output_schema} summary="Output JSON schema" />
          </>
        )}
      </div>
    </Drawer>
  )
}

function MetricsPanel({ names }: { names: Record<string, string> }) {
  const [days, setDays] = useState(14)
  const m = useApi<AgentMetrics>(`/agents/metrics?days=${days}`)
  return (
    <Card
      title="Execution metrics"
      actions={
        <label className="flex items-center gap-2 text-sm">
          <span className="text-slate-600">Window</span>
          <select className={inputClass} value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[1, 7, 14, 30, 90].map((d) => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}
          </select>
        </label>
      }
    >
      {m.loading && !m.data && <Spinner />}
      {m.error && <ErrorAlert message={m.error} onRetry={m.reload} />}
      {m.data && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Daily executions and failures</h3>
              {m.data.daily.length === 0 ? (
                <p className="text-sm text-slate-500">No executions in this window.</p>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={m.data.daily}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" fontSize={12} />
                      <YAxis allowDecimals={false} fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="executions" name="Executions" stroke="#4f46e5" strokeWidth={2} />
                      <Line type="monotone" dataKey="failures" name="Failures" stroke="#e11d48" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Workflows by status</h3>
              <CountList counts={m.data.workflows} empty="No workflows in this window." />
            </div>
          </div>
          {m.data.agents.length === 0 ? (
            <p className="text-sm text-slate-500">No per-agent executions in this window.</p>
          ) : (
            <Table head={['Agent', 'Executions', 'Success rate', 'Avg duration', 'p95 duration', 'Avg confidence']}>
              {[...m.data.agents].sort((a, b) => a.agent_id.localeCompare(b.agent_id)).map((a) => (
                <tr key={a.agent_id}>
                  <Td>{names[a.agent_id] ?? a.agent_id}</Td>
                  <Td>{a.executions}</Td>
                  <Td>{pct(a.success_rate)}</Td>
                  <Td>{ms(a.avg_duration_ms)}</Td>
                  <Td>{ms(a.p95_duration_ms)}</Td>
                  <Td>{a.avg_confidence.toFixed(3)}</Td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      )}
    </Card>
  )
}

function ErrorsPanel({ names }: { names: Record<string, string> }) {
  const errs = useApi<AgentErrorRow[]>('/agents/errors?limit=50')
  return (
    <Card title="Recent agent errors">
      {errs.loading && <Spinner />}
      {errs.error && <ErrorAlert message={errs.error} onRetry={errs.reload} />}
      {errs.data && errs.data.length === 0 && <p className="text-sm text-slate-500">No agent errors recorded.</p>}
      {errs.data && errs.data.length > 0 && (
        <Table head={['Time', 'Agent', 'Type', 'Message', 'Retryable']}>
          {errs.data.map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap">{formatDate(e.at, true)}</Td>
              <Td>{names[e.agent_id] ?? e.agent_id}</Td>
              <Td className="font-mono text-xs">{e.error_type}</Td>
              <Td>{e.message}</Td>
              <Td>{e.retryable ? 'yes' : 'no'}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export default function AgentMonitoringPage() {
  const agents = useApi<AgentRow[]>('/agents')
  const [selected, setSelected] = useState<AgentRow | null>(null)
  const close = useCallback(() => setSelected(null), [])
  const names = Object.fromEntries((agents.data ?? []).map((a) => [a.id, `${a.number}. ${a.name}`]))

  return (
    <>
      <PageHeader title="Agent monitoring" subtitle={agents.data ? `${agents.data.length} registered agents across five stages.` : 'Registered agents, their status and execution history.'} />
      <Notice>Agent status is derived from stored records (instruction file, knowledge index, training runs, evaluations and benchmarks), never from prompts alone.</Notice>
      <div className="mt-6 space-y-6">
        {agents.loading && <Spinner />}
        {agents.error && <ErrorAlert message={agents.error} onRetry={agents.reload} />}
        {agents.data && agents.data.length === 0 && <EmptyState title="No agents registered" />}
        {agents.data &&
          STAGES.map(({ stage, title }) => {
            const rows = agents.data!.filter((a) => a.stage === stage)
            if (rows.length === 0) return null
            return (
              <Card key={stage} title={`${title} (${rows.length})`}>
                <Table head={['#', 'Agent', 'Status', 'Executions', 'Success rate', 'Avg duration', 'Instructions', '']}>
                  {rows.map((a) => (
                    <tr key={a.id}>
                      <Td>{a.number}</Td>
                      <Td className="font-medium text-slate-900">{a.name}</Td>
                      <Td>
                        <StatusBadge status={a.status} />
                        {a.status_reason && <p className="mt-1 max-w-xs text-xs text-slate-500">{a.status_reason}</p>}
                      </Td>
                      <Td>{a.executions}</Td>
                      <Td>{pct(a.success_rate)}</Td>
                      <Td>{ms(a.avg_duration_ms)}</Td>
                      <Td>
                        <span className="block max-w-48 truncate font-mono text-xs" title={a.instruction_path ?? undefined}>{a.instruction_path ?? '—'}</span>
                        <span className="font-mono text-xs text-slate-500">{shortSha(a.instruction_sha256)}</span>
                      </Td>
                      <Td>
                        <button type="button" className="text-sm font-medium text-indigo-600 hover:underline" onClick={() => setSelected(a)} aria-label={`Details for ${a.name}`}>
                          Details
                        </button>
                      </Td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )
          })}
        {agents.data && agents.data.some((a) => !STAGES.some((s) => s.stage === a.stage)) && (
          <Card title="Other stages">
            <ul className="text-sm">{agents.data.filter((a) => !STAGES.some((s) => s.stage === a.stage)).map((a) => <li key={a.id}>{a.name} ({label(a.stage)})</li>)}</ul>
          </Card>
        )}
        <MetricsPanel names={names} />
        <ErrorsPanel names={names} />
      </div>
      {selected && <AgentDrawer agent={selected} onClose={close} />}
    </>
  )
}
