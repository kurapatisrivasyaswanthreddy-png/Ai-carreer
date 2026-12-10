/** Shared pieces for pages that show AgentResponse output. */
import { Bot, ChevronDown, Loader2 } from 'lucide-react'
import type { AgentResponse } from '../../types/api'
import { Badge, Notice } from '../../components/ui'

const SEVERITY: Record<string, 'gray' | 'amber' | 'red'> = { info: 'gray', warning: 'amber', error: 'red', critical: 'red' }

/** Warnings plus a collapsible "Evidence & validation" panel for any AgentResponse. */
export function AgentMeta({ response }: { response: AgentResponse<unknown> }) {
  const findings = response.validation.filter((f) => f.severity !== 'info')
  return (
    <div className="space-y-2">
      {response.warnings.map((w, i) => (
        <Notice key={i} tone="warning">
          {w}
        </Notice>
      ))}
      <details className="group rounded-lg border border-slate-200 bg-white text-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-slate-700">
          <span className="font-medium">Evidence &amp; validation</span>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            Confidence {Math.round(response.confidence * 100)}% · {response.evidence.length} sources · {findings.length} findings
            <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
          </span>
        </summary>
        <div className="space-y-3 border-t border-slate-100 px-3 py-3">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Evidence</p>
            {response.evidence.length === 0 ? (
              <p className="text-slate-500">No evidence sources were recorded.</p>
            ) : (
              <ul className="space-y-1">
                {response.evidence.map((e, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge>{e.kind.replace('_', ' ')}</Badge>
                    <span className="text-slate-700">{e.description}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Validation findings</p>
            {findings.length === 0 ? (
              <p className="text-slate-500">No warnings or errors from the validation agents.</p>
            ) : (
              <ul className="space-y-1">
                {findings.map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge color={SEVERITY[f.severity] ?? 'gray'}>{f.severity}</Badge>
                    <span className="text-slate-700">
                      {f.message}
                      {f.validator && <span className="text-slate-400"> ({f.validator})</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Workflow {response.workflow.workflow_type} · {response.workflow.status} · agents: {response.workflow.routed_agents.join(', ') || '—'}
          </p>
        </div>
      </details>
    </div>
  )
}

/** Shown while a (slow) multi-agent workflow runs. */
export function AgentWorking({ label = 'Agents are working…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-900">
      <Bot className="size-5 shrink-0" aria-hidden />
      <span className="flex-1">{label} This can take 10–60 seconds.</span>
      <Loader2 className="size-4 animate-spin" aria-hidden />
    </div>
  )
}

/** Inline list of skill chips. */
export function Chips({ items, color = 'gray', empty = '—' }: { items: string[]; color?: 'green' | 'amber' | 'red' | 'blue' | 'gray'; empty?: string }) {
  if (items.length === 0) return <span className="text-sm text-slate-400">{empty}</span>
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((s) => (
        <Badge key={s} color={color}>
          {s}
        </Badge>
      ))}
    </div>
  )
}

/** Job verification status + source, shown on every job. */
export function JobProvenance({ status, source, sourceUrl }: { status: string; source: string; sourceUrl?: string | null }) {
  const color = status === 'verified' ? 'green' : status === 'flagged' ? 'red' : 'amber'
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <Badge color={color}>{status}</Badge>
      <span>
        Source:{' '}
        {sourceUrl ? (
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
            {source}
          </a>
        ) : (
          source
        )}
      </span>
    </span>
  )
}
