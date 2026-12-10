import { Map as MapIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, Button, Card, ErrorAlert, Field, PageHeader, StatCard, Table, Td, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse, Job } from '../../types/api'
import type { CareerPathInfo, GapResult, StoredMatch } from '../../types/candidate'
import { AgentMeta, AgentWorking, Chips } from './AgentMeta'
import { pct } from './format'

const PRIORITY_COLOR = { critical: 'red', high: 'red', medium: 'amber', low: 'gray', none: 'gray' } as const

type GapTarget = { career_path: string } | { job_id: string }

export default function SkillGapPage() {
  const navigate = useNavigate()
  const paths = useApi<CareerPathInfo[]>('/skills/career-paths')
  const matches = useApi<StoredMatch[]>('/jobs/matches')
  const saved = useApi<Job[]>('/jobs/saved')
  const [kind, setKind] = useState<'career_path' | 'job_id'>('career_path')
  const [value, setValue] = useState('')
  const [result, setResult] = useState<{ res: AgentResponse<GapResult>; target: GapTarget } | null>(null)

  const jobs = new Map<string, string>()
  matches.data?.forEach((m) => jobs.set(m.job_id, `${m.title} · ${m.company} (match ${m.final_score})`))
  saved.data?.forEach((j) => { if (!jobs.has(j.id)) jobs.set(j.id, `${j.title} · ${j.company_name} (saved)`) })

  const analyze = useAction(async (target: GapTarget) => (await api.post<AgentResponse<GapResult>>('/skills/analyze', target)).data)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!value) return
    const target: GapTarget = kind === 'career_path' ? { career_path: value } : { job_id: value }
    const res = await analyze.run(target)
    if (res) setResult({ res, target })
  }

  const r = result?.res.result
  const chartData = r?.prioritised_gaps.slice(0, 12).map((g) => ({ skill: g.skill, hours: g.estimated_hours })) ?? []
  const listsError = paths.error || matches.error || saved.error

  return (
    <div className="space-y-6">
      <PageHeader title="Skill gap analysis" subtitle="Compare your skills with a career path or a specific job, then turn the gaps into a roadmap." />

      <Card title="Choose a target">
        <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-[12rem_1fr_auto]">
          <Field label="Target type">
            <select className={inputClass} value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setValue('') }}>
              <option value="career_path">Career path</option>
              <option value="job_id">Job (matched or saved)</option>
            </select>
          </Field>
          <Field label={kind === 'career_path' ? 'Career path' : 'Job'}>
            <select className={inputClass} value={value} onChange={(e) => setValue(e.target.value)} disabled={paths.loading || matches.loading || saved.loading}>
              <option value="">Select…</option>
              {kind === 'career_path'
                ? paths.data?.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)
                : [...jobs.entries()].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <div className="flex items-end">
            <Button type="submit" loading={analyze.pending} disabled={!value}>Analyse gap</Button>
          </div>
        </form>
        {kind === 'job_id' && !matches.loading && !saved.loading && jobs.size === 0 && (
          <p className="mt-2 text-sm text-slate-500">No matched or saved jobs yet. Run job matching or save a job first.</p>
        )}
        {kind === 'career_path' && value && (
          <p className="mt-2 text-sm text-slate-600">{paths.data?.find((p) => p.name === value)?.summary}</p>
        )}
        <div className="mt-3 space-y-3">
          {listsError && <ErrorAlert message={listsError} onRetry={() => { void paths.reload(); void matches.reload(); void saved.reload() }} />}
          {analyze.pending && <AgentWorking label="The Skill Gap agent is comparing your skills…" />}
          {analyze.error && <ErrorAlert message={analyze.error} />}
        </div>
      </Card>

      {result && r && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">{r.target.name}</h2>
            <Button onClick={() => navigate('/candidate/roadmap', { state: { target: result.target } })}>
              <MapIcon className="size-4" aria-hidden /> Generate roadmap for this target
            </Button>
          </div>
          <AgentMeta response={result.res} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Overall coverage" value={pct(r.overall_coverage)} hint="Partial matches count half" />
            <StatCard label="Required coverage" value={pct(r.required_coverage)} />
            <StatCard label="Preferred coverage" value={pct(r.preferred_coverage)} />
            <StatCard label="Estimated learning" value={`${r.total_learning_hours} h`} hint="Rough estimate from the skill catalogue" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Skill status">
              <div className="space-y-3 text-sm">
                <div><p className="mb-1 font-medium">Matching ({r.matching.length})</p><Chips items={r.matching} color="green" empty="None" /></div>
                <div><p className="mb-1 font-medium">Partial ({r.partial.length})</p><Chips items={r.partial} color="amber" empty="None" /></div>
                <div><p className="mb-1 font-medium">Missing ({r.missing.length})</p><Chips items={r.missing} color="red" empty="None" /></div>
                <div><p className="mb-1 font-medium">Critical gaps ({r.critical_missing.length})</p><Chips items={r.critical_missing} color="red" empty="None" /></div>
              </div>
            </Card>
            <Card title="Estimated hours per gap">
              {chartData.length === 0 ? (
                <p className="text-sm text-slate-500">No gaps — you hold every listed skill.</p>
              ) : (
                <div className="h-64" role="img" aria-label="Estimated learning hours per skill gap">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 40, left: -16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="skill" angle={-35} textAnchor="end" interval={0} tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="hours" name="Hours" fill="#4f46e5" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <Card title="Prioritised gaps">
            {r.prioritised_gaps.length === 0 ? (
              <p className="text-sm text-slate-500">No gaps found.</p>
            ) : (
              <Table head={['Skill', 'Priority', 'Status', 'Importance', 'Related skills you hold', 'Est. hours']}>
                {r.prioritised_gaps.map((g) => (
                  <tr key={g.skill}>
                    <Td className="font-medium">{g.skill}{g.is_critical && <span className="ml-1 text-xs text-rose-600">critical</span>}</Td>
                    <Td><Badge color={PRIORITY_COLOR[g.priority]}>{g.priority}</Badge></Td>
                    <Td>{g.status}</Td>
                    <Td>{g.importance}</Td>
                    <Td>{g.related_skills_held.join(', ') || '—'}</Td>
                    <Td>{g.estimated_hours}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
