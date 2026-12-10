import { ExternalLink } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, PageHeader, ScoreBar, Spinner, formatDate, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse } from '../../types/api'
import type { CareerPathInfo, Roadmap, RoadmapModule, RoadmapProgress, StoredMatch } from '../../types/candidate'
import { AgentMeta, AgentWorking } from './AgentMeta'

type Target = { career_path?: string; job_id?: string }

function Module({ m, onToggle, busy }: { m: RoadmapModule; onToggle: (taskId: string, done: boolean) => void; busy: string | null }) {
  const done = m.tasks.filter((t) => t.is_completed).length
  return (
    <details className="rounded-xl border border-slate-200 bg-white shadow-sm" open={done < m.tasks.length}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-4">
        <span className="font-semibold text-slate-900">Week {m.week}: {m.title}</span>
        <span className="text-xs text-slate-500">{done}/{m.tasks.length} tasks · {m.study_hours} h</span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 p-4 text-sm">
        {m.objectives.length > 0 && <div><p className="font-medium">Objectives</p><ul className="list-disc pl-5 text-slate-700">{m.objectives.map((o) => <li key={o}>{o}</li>)}</ul></div>}
        {m.prerequisites.length > 0 && <p><span className="font-medium">Prerequisites:</span> {m.prerequisites.join(', ')}</p>}
        {m.project && <p><span className="font-medium">Project:</span> {m.project}</p>}
        <ul className="space-y-2">
          {m.tasks.map((t) => (
            <li key={t.id} className="flex items-start gap-3">
              <input
                id={`task-${t.id}`}
                type="checkbox"
                className="mt-1 size-4 accent-indigo-600"
                checked={t.is_completed}
                disabled={busy === t.id}
                onChange={(e) => onToggle(t.id, e.target.checked)}
              />
              <label htmlFor={`task-${t.id}`} className="flex-1">
                <span className={t.is_completed ? 'text-slate-400 line-through' : 'text-slate-800'}>{t.title}</span>{' '}
                <Badge>{t.task_type}</Badge> <span className="text-xs text-slate-500">{t.estimated_hours} h</span>
                {t.completed_at && <span className="ml-1 text-xs text-emerald-600">done {formatDate(t.completed_at)}</span>}
              </label>
              {t.resource && (
                <a href={t.resource.url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs text-indigo-600 hover:underline">
                  {t.resource.title}{t.resource.provider && ` (${t.resource.provider})`} <ExternalLink className="size-3" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  )
}

export default function RoadmapPage() {
  const location = useLocation()
  const initial = ((location.state as { target?: Target } | null)?.target) ?? {}
  const roadmaps = useApi<Roadmap[]>('/roadmap')
  const paths = useApi<CareerPathInfo[]>('/skills/career-paths')
  const matches = useApi<StoredMatch[]>('/jobs/matches')
  const [kind, setKind] = useState<'career_path' | 'job_id'>(initial.job_id ? 'job_id' : 'career_path')
  const [value, setValue] = useState(initial.job_id ?? initial.career_path ?? '')
  const [hours, setHours] = useState('')
  const [busyTask, setBusyTask] = useState<string | null>(null)
  const [agent, setAgent] = useState<AgentResponse<unknown> | null>(null)

  const generate = useAction(async (body: Record<string, unknown>) => (await api.post<AgentResponse<unknown> & { roadmap: Roadmap }>('/roadmap/generate', body)).data)
  const toggle = useAction(async (taskId: string, done: boolean) =>
    (await api.patch<{ task_id: string; is_completed: boolean; progress: RoadmapProgress }>(`/roadmap/tasks/${taskId}`, { is_completed: done })).data)

  const onGenerate = async (e: FormEvent) => {
    e.preventDefault()
    if (!value) return
    const body: Record<string, unknown> = { [kind]: value }
    if (hours) body.weekly_hours = Number(hours)
    const res = await generate.run(body)
    if (res) {
      setAgent(res)
      roadmaps.setData([res.roadmap])
    }
  }

  const onToggle = async (taskId: string, done: boolean) => {
    setBusyTask(taskId)
    const res = await toggle.run(taskId, done)
    setBusyTask(null)
    if (!res || !roadmaps.data) return
    roadmaps.setData(roadmaps.data.map((r) => ({
      ...r,
      progress: r.modules.some((m) => m.tasks.some((t) => t.id === taskId)) ? res.progress : r.progress,
      modules: r.modules.map((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, is_completed: res.is_completed, completed_at: res.is_completed ? new Date().toISOString() : null } : t)) })),
    })))
  }

  const active = roadmaps.data?.[0]

  return (
    <div className="space-y-6">
      <PageHeader title="Learning roadmap" subtitle="A weekly plan built from your prioritised skill gaps." />

      <Card title={active ? 'Generate a new roadmap (archives the current one)' : 'Generate a roadmap'}>
        <form onSubmit={onGenerate} className="grid gap-4 md:grid-cols-[12rem_1fr_10rem_auto]">
          <Field label="Target type">
            <select className={inputClass} value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setValue('') }}>
              <option value="career_path">Career path</option>
              <option value="job_id">Matched job</option>
            </select>
          </Field>
          <Field label={kind === 'career_path' ? 'Career path' : 'Job'}>
            <select className={inputClass} value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">Select…</option>
              {kind === 'career_path'
                ? paths.data?.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)
                : matches.data?.map((m) => <option key={m.job_id} value={m.job_id}>{m.title} · {m.company}</option>)}
              {value && kind === 'job_id' && !matches.data?.some((m) => m.job_id === value) && <option value={value}>Selected job</option>}
            </select>
          </Field>
          <Field label="Hours per week" hint="2–60; blank uses your profile">
            <input type="number" min={2} max={60} className={inputClass} value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
          <div className="flex items-end"><Button type="submit" loading={generate.pending} disabled={!value}>Generate</Button></div>
        </form>
        <div className="mt-3 space-y-3">
          {(paths.error || matches.error) && <ErrorAlert message={(paths.error || matches.error) as string} />}
          {generate.pending && <AgentWorking label="The Learning Roadmap agent is planning your weeks…" />}
          {generate.error && <ErrorAlert message={generate.error} />}
          {agent && <AgentMeta response={agent} />}
        </div>
      </Card>

      {toggle.error && <ErrorAlert message={toggle.error} />}
      {roadmaps.loading && !roadmaps.data ? <Spinner label="Loading roadmap" /> : roadmaps.error ? <ErrorAlert message={roadmaps.error} onRetry={roadmaps.reload} /> : !active ? (
        <EmptyState title="No active roadmap">Choose a target above, or start from the skill gap page.</EmptyState>
      ) : (
        <div className="space-y-4">
          <Card title={`${active.target_role}`}>
            <p className="mb-3 text-sm text-slate-600">
              {active.total_weeks} weeks · {active.weekly_hours} h/week · created {formatDate(active.created_at)} · status {active.status}
            </p>
            <ScoreBar label={`Progress: ${active.progress.tasks_completed}/${active.progress.tasks_total} tasks, ${active.progress.hours_completed}/${active.progress.hours_total} h`} value={active.progress.percent} />
          </Card>
          {active.modules.length === 0 ? <EmptyState title="No modules">No skill gaps were found for this target.</EmptyState> : active.modules.map((m) => <Module key={m.id} m={m} onToggle={onToggle} busy={busyTask} />)}
        </div>
      )}
    </div>
  )
}
