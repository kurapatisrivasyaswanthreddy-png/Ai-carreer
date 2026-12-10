import { useCallback, useState } from 'react'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, inputClass, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { WorkflowDetail, WorkflowFindingRow, WorkflowSummary, WorkflowType } from '../../types/admin'
import { Drawer, JsonView, KV, Pager, PassBadge } from './adminUi'
import { PAGE_SIZE, label, qs } from './format'

const STATUSES = ['pending', 'running', 'completed', 'completed_with_warnings', 'awaiting_human_review', 'failed', 'denied']

function Findings({ rows }: { rows: WorkflowFindingRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">No findings.</p>
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((f, i) => (
        <li key={i} className="rounded-lg border border-slate-200 p-2">
          <div className="flex flex-wrap items-center gap-2">
            {f.severity && <StatusBadge status={f.severity === 'info' ? 'info' : f.severity === 'warning' ? 'warning' : 'failed'} />}
            {f.code && <span className="font-mono text-xs">{f.code}</span>}
            {f.validator && <span className="text-xs text-slate-500">by {f.validator}</span>}
            {f.target_agent_id && <span className="text-xs text-slate-500">→ {f.target_agent_id}</span>}
          </div>
          {f.message && <p className="mt-1 text-slate-700">{f.message}</p>}
        </li>
      ))}
    </ul>
  )
}

function WorkflowDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const wf = useApi<WorkflowDetail>(`/agents/workflows/${id}`)
  const w = wf.data
  const r = w?.report
  return (
    <Drawer title="Workflow details" onClose={onClose}>
      {wf.loading && <Spinner />}
      {wf.error && <ErrorAlert message={wf.error} onRetry={wf.reload} />}
      {w && (
        <div className="space-y-6">
          <KV
            items={[
              ['ID', <span key="id" className="font-mono text-xs">{w.id}</span>],
              ['Type', label(w.workflow_type)],
              ['Status', <StatusBadge key="st" status={w.status} />],
              ['Correction rounds', w.correction_rounds],
              ['Created', formatDate(w.created_at, true)],
              ['Finished', formatDate(w.finished_at, true)],
            ]}
          />
          <section>
            <h3 className="mb-2 text-sm font-semibold">Routed agents</h3>
            <div className="flex flex-wrap gap-1">{w.routed_agents.length ? w.routed_agents.map((a) => <Badge key={a} color="blue">{a}</Badge>) : <span className="text-sm text-slate-500">None</span>}</div>
          </section>
          {r?.error && <ErrorAlert message={r.error} />}
          {r?.denied && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-rose-700">Denied by privacy and security checks</h3>
              <Findings rows={r.denied} />
            </section>
          )}
          {r?.human_review_reason && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-amber-800">Awaiting human review because</h3>
              <Findings rows={r.human_review_reason} />
            </section>
          )}
          {r?.sections && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Report sections ({Object.keys(r.sections).length})</h3>
              <div className="space-y-2">
                {Object.entries(r.sections).map(([aid, env]) => <JsonView key={aid} value={env} summary={aid} />)}
              </div>
            </section>
          )}
          {r?.failed_or_rejected && Object.keys(r.failed_or_rejected).length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-rose-700">Failed or rejected</h3>
              <ul className="space-y-1 text-sm">
                {Object.entries(r.failed_or_rejected).map(([aid, why]) => <li key={aid}><span className="font-mono text-xs">{aid}</span>: {why}</li>)}
              </ul>
            </section>
          )}
          {r?.validation_summary && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Validation findings</h3>
              <Findings rows={r.validation_summary.findings} />
            </section>
          )}
          {w.validations && w.validations.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Validator results</h3>
              <Table head={['Validator', 'Target', 'Result', 'Severity', 'Findings']}>
                {w.validations.map((v, i) => (
                  <tr key={i}>
                    <Td className="font-mono text-xs">{v.validator}</Td>
                    <Td className="font-mono text-xs">{v.target ?? '—'}</Td>
                    <Td><PassBadge passed={v.passed} /></Td>
                    <Td>{v.severity}</Td>
                    <Td><JsonView value={v.findings} summary="Findings" /></Td>
                  </tr>
                ))}
              </Table>
            </section>
          )}
          {w.messages && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Message timeline ({w.messages.length})</h3>
              {w.messages.length === 0 ? <p className="text-sm text-slate-500">No messages recorded.</p> : (
                <ol className="space-y-2 border-l border-slate-200 pl-4">
                  {w.messages.map((m, i) => (
                    <li key={i} className="text-sm">
                      <p className="text-xs text-slate-500">{formatDate(m.at, true)}</p>
                      <p><span className="font-mono text-xs">{m.sender}</span> → <span className="font-mono text-xs">{m.recipient}</span> <Badge>{m.type}</Badge></p>
                      <div className="mt-1"><JsonView value={m.payload} summary="Payload" /></div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
          {r && <JsonView value={r} summary="Full report JSON" />}
        </div>
      )}
    </Drawer>
  )
}

function RunForm({ types, onRan }: { types: WorkflowType[]; onRan: (id: string) => void }) {
  const [type, setType] = useState(types[0]?.workflow_type ?? '')
  const [params, setParams] = useState('{}')
  const [parseError, setParseError] = useState<string | null>(null)
  const run = useAction(async (workflow_type: string, p: Record<string, unknown>) => {
    const { data } = await api.post<WorkflowSummary>('/agents/workflows/run', { workflow_type, params: p })
    onRan(data.id)
  })
  const stages = types.find((t) => t.workflow_type === type)?.stages ?? []
  const submit = () => {
    let p: unknown
    try {
      p = JSON.parse(params || '{}')
    } catch {
      setParseError('Parameters must be valid JSON.')
      return
    }
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      setParseError('Parameters must be a JSON object.')
      return
    }
    setParseError(null)
    void run.run(type, p as Record<string, unknown>)
  }
  return (
    <Card title="Run a workflow">
      <form className="grid gap-4 lg:grid-cols-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <div className="space-y-3">
          <Field label="Workflow type">
            <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
              {types.map((t) => <option key={t.workflow_type} value={t.workflow_type}>{label(t.workflow_type)}</option>)}
            </select>
          </Field>
          {stages.length > 0 && (
            <div className="text-xs text-slate-600">
              <p className="font-medium">Routing plan</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4">{stages.map((s, i) => <li key={i}>{s.join(', ')}</li>)}</ol>
            </div>
          )}
        </div>
        <div className="lg:col-span-2">
          <Field label="Parameters (JSON object)" hint='For example {"resume_id": "…"}. The run uses your admin identity.'>
            <textarea className={`${inputClass} font-mono`} rows={5} value={params} onChange={(e) => setParams(e.target.value)} spellCheck={false} />
          </Field>
        </div>
        <div className="flex items-center gap-3 lg:col-span-3">
          <Button type="submit" loading={run.pending} disabled={!type}>Run workflow</Button>
          {(parseError ?? run.error) && <span role="alert" className="text-sm text-rose-700">{parseError ?? run.error}</span>}
        </div>
      </form>
    </Card>
  )
}

export default function WorkflowMonitoringPage() {
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [offset, setOffset] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const list = useApi<WorkflowSummary[]>(`/agents/workflows${qs({ workflow_type: type, status_filter: status, limit: PAGE_SIZE, offset })}`)
  const types = useApi<WorkflowType[]>('/agents/workflows/types')
  const close = useCallback(() => setOpenId(null), [])

  return (
    <>
      <PageHeader title="Workflow monitoring" subtitle="Chief orchestrator runs: routing, validation, corrections and final reports." />
      <div className="space-y-6">
        {types.error && <ErrorAlert message={types.error} onRetry={types.reload} />}
        {types.data && types.data.length > 0 && <RunForm types={types.data} onRan={(id) => { void list.reload(); setOpenId(id) }} />}
        <Card title="Workflows">
          <div className="mb-4 flex flex-wrap gap-3">
            <Field label="Type">
              <select className={inputClass} value={type} onChange={(e) => { setType(e.target.value); setOffset(0) }}>
                <option value="">All types</option>
                {(types.data ?? []).map((t) => <option key={t.workflow_type} value={t.workflow_type}>{label(t.workflow_type)}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0) }}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
              </select>
            </Field>
          </div>
          {list.loading && !list.data && <Spinner />}
          {list.error && <ErrorAlert message={list.error} onRetry={list.reload} />}
          {list.data && list.data.length === 0 && <EmptyState title="No workflows match these filters" />}
          {list.data && list.data.length > 0 && (
            <Table head={['Created', 'Type', 'Status', 'Agents', 'Corrections', 'Finished', '']}>
              {list.data.map((w) => (
                <tr key={w.id}>
                  <Td className="whitespace-nowrap">{formatDate(w.created_at, true)}</Td>
                  <Td>{label(w.workflow_type)}</Td>
                  <Td><StatusBadge status={w.status} /></Td>
                  <Td>{w.routed_agents.length}</Td>
                  <Td>{w.correction_rounds}</Td>
                  <Td className="whitespace-nowrap">{formatDate(w.finished_at, true)}</Td>
                  <Td>
                    <button type="button" className="text-sm font-medium text-indigo-600 hover:underline" onClick={() => setOpenId(w.id)}>View</button>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          {list.data && <Pager offset={offset} limit={PAGE_SIZE} count={list.data.length} onChange={setOffset} />}
        </Card>
        <Notice>Workflows marked “awaiting human review” had critical fairness or privacy findings; their output is held until a person reviews it.</Notice>
      </div>
      {openId && <WorkflowDrawer id={openId} onClose={close} />}
    </>
  )
}
