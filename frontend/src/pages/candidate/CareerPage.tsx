import { ExternalLink, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, Notice, PageHeader, ScoreBar, Table, Td, formatMoney, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse } from '../../types/api'
import type { CareerPathInfo, CareerRec, CertRec, MarketReport, SalaryReport } from '../../types/candidate'
import { AgentMeta, AgentWorking, Chips } from './AgentMeta'
import { pct } from './format'

function Recommendations({ onLoaded }: { onLoaded: (paths: string[]) => void }) {
  const [res, setRes] = useState<AgentResponse<{ recommendations: CareerRec[] }> | null>(null)
  const run = useAction(async () => (await api.post<AgentResponse<{ recommendations: CareerRec[] }>>('/career/recommendations')).data)
  return (
    <Card
      title="Career path recommendations"
      actions={<Button loading={run.pending} onClick={async () => { const r = await run.run(); if (r) { setRes(r); onLoaded(r.result.recommendations.map((x) => x.career_path)) } }}>
        <Sparkles className="size-4" aria-hidden /> {res ? 'Refresh' : 'Generate'}
      </Button>}
    >
      {run.pending && <AgentWorking label="The Career Path agent is analysing your profile…" />}
      {run.error && <ErrorAlert message={run.error} />}
      {!res && !run.pending && <p className="text-sm text-slate-500">Generate recommendations based on your skills, resume and goals.</p>}
      {res && (
        <div className="space-y-4">
          <AgentMeta response={res} />
          {res.result.recommendations.length === 0 ? <EmptyState title="No recommendations" /> : res.result.recommendations.map((r) => (
            <div key={r.career_path} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{r.career_path}</p>
                  <p className="text-sm text-slate-600">{r.summary}</p>
                </div>
                <div className="w-40"><ScoreBar label="Fit score" value={r.fit_score} /></div>
              </div>
              <ul className="mt-2 list-disc pl-5 text-sm text-slate-700">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div><p className="mb-1 font-medium">Matched skills</p><Chips items={r.matched_skills} color="green" empty="None" /></div>
                <div><p className="mb-1 font-medium">Skills to build</p><Chips items={r.missing_skills} color="red" empty="None" /></div>
              </div>
              {r.progression.length > 0 && <p className="mt-3 text-sm"><span className="font-medium">Progression:</span> {r.progression.join(' → ')}</p>}
              <details className="mt-3 text-xs text-slate-600">
                <summary className="cursor-pointer font-medium">How this was computed</summary>
                <p className="mt-1">Core coverage {pct(r.details.core_coverage)} · supporting coverage {pct(r.details.supporting_coverage)} · profile similarity {pct(r.details.semantic_similarity)}</p>
                <p>Formula: {r.details.formula} · embeddings: {r.details.embedding_model}</p>
                <a href={r.details.onet_reference} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">
                  O*NET occupation reference <ExternalLink className="size-3" aria-hidden />
                </a>
              </details>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function Certifications({ paths }: { paths: string[] }) {
  const [path, setPath] = useState('')
  const [res, setRes] = useState<AgentResponse<{ recommendations: CertRec[]; held: string[] }> | null>(null)
  const run = useAction(async () => (await api.post<AgentResponse<{ recommendations: CertRec[]; held: string[] }>>('/career/certifications', null, { params: path ? { career_path: path } : {} })).data)
  return (
    <Card title="Certifications">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Career path (optional)">
          <select className={inputClass} value={path} onChange={(e) => setPath(e.target.value)}>
            <option value="">My top recommended path</option>
            {paths.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Button variant="secondary" loading={run.pending} onClick={async () => setRes((await run.run()) ?? null)}>Find certifications</Button>
      </div>
      <div className="mt-3 space-y-3">
        {run.pending && <AgentWorking label="The Certification agent is checking official catalogues…" />}
        {run.error && <ErrorAlert message={run.error} />}
        {res && (
          <>
            <AgentMeta response={res} />
            {res.result.held.length > 0 && <p className="text-sm text-slate-600">Certifications on your resume: {res.result.held.join(', ')}</p>}
            {res.result.recommendations.length === 0 ? <EmptyState title="No relevant certifications found" /> : (
              <ul className="space-y-3">
                {res.result.recommendations.map((c) => (
                  <li key={c.name} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={c.official_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline">
                        {c.name} <ExternalLink className="size-3" aria-hidden />
                      </a>
                      <Badge>{c.level}</Badge>
                      {c.already_held && <Badge color="green">already held</Badge>}
                    </div>
                    <p className="text-slate-600">{c.provider} · recommended experience: {c.recommended_experience}</p>
                    <div className="mt-1"><Chips items={c.matching_skills} color="green" empty="No overlapping skills (recommended for the career path)" /></div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Card>
  )
}

function Market() {
  const [days, setDays] = useState(90)
  const [res, setRes] = useState<AgentResponse<MarketReport> | null>(null)
  const run = useAction(async () => (await api.get<AgentResponse<MarketReport>>('/career/market', { params: { days } })).data)
  const r = res?.result
  return (
    <Card title="Market report">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Window">
          <select className={inputClass} value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[30, 90, 180, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
        </Field>
        <Button variant="secondary" loading={run.pending} onClick={async () => setRes((await run.run()) ?? null)}>Load report</Button>
      </div>
      <div className="mt-3 space-y-3">
        {run.pending && <AgentWorking label="The Market Intelligence agent is analysing listings…" />}
        {run.error && <ErrorAlert message={run.error} />}
        {res && r && (
          <>
            <AgentMeta response={res} />
            <p className="text-sm text-slate-600">{r.jobs_analyzed} listings analysed over {r.window_days} days. Source: {r.source}.</p>
            {r.top_skills.length === 0 ? <EmptyState title="No skill data in this window" /> : (
              <div className="h-72" role="img" aria-label="Top skills by number of listings">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={r.top_skills.slice(0, 15)} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <YAxis type="category" dataKey="skill" tick={{ fontSize: 11 }} width={90} />
                    <Tooltip />
                    <Bar dataKey="job_count" name="Listings" fill="#4f46e5" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div>
              <p className="mb-1 text-sm font-medium">Emerging skills</p>
              {r.emerging_skills.length === 0 ? <p className="text-sm text-slate-500">Not enough data to detect emerging skills.</p> : (
                <Table head={['Skill', 'Recent share', 'Previous share']}>
                  {r.emerging_skills.map((e) => <tr key={e.skill}><Td>{e.skill}</Td><Td>{pct(e.recent_share, 1)}</Td><Td>{pct(e.previous_share, 1)}</Td></tr>)}
                </Table>
              )}
            </div>
            {r.top_titles.length > 0 && <p className="text-sm text-slate-600"><span className="font-medium">Top titles:</span> {r.top_titles.map((t) => `${t.title} (${t.count})`).join(', ')}</p>}
          </>
        )}
      </div>
    </Card>
  )
}

function Salary() {
  const [f, setF] = useState({ role: '', location: '', min_experience: '', max_experience: '' })
  const [res, setRes] = useState<AgentResponse<SalaryReport> | null>(null)
  const run = useAction(async () => {
    const params: Record<string, string> = {}
    for (const [k, v] of Object.entries(f)) if (v.trim()) params[k] = v.trim()
    return (await api.get<AgentResponse<SalaryReport>>('/career/salary', { params })).data
  })
  const onSubmit = async (e: FormEvent) => { e.preventDefault(); setRes((await run.run()) ?? null) }
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Card title="Salary insight">
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Role"><input className={inputClass} value={f.role} onChange={set('role')} placeholder="e.g. Data Analyst" /></Field>
        <Field label="Location"><input className={inputClass} value={f.location} onChange={set('location')} /></Field>
        <Field label="Min experience (yrs)"><input type="number" min={0} className={inputClass} value={f.min_experience} onChange={set('min_experience')} /></Field>
        <Field label="Max experience (yrs)"><input type="number" min={0} className={inputClass} value={f.max_experience} onChange={set('max_experience')} /></Field>
        <div className="flex items-end"><Button type="submit" variant="secondary" loading={run.pending}>Get insight</Button></div>
      </form>
      <div className="mt-3 space-y-3">
        {run.pending && <AgentWorking label="The Salary agent is computing benchmarks…" />}
        {run.error && <ErrorAlert message={run.error} />}
        {res && (
          <>
            <AgentMeta response={res} />
            {res.result.results.length === 0 ? <Notice tone="warning">No listings with published salaries match these filters, so no estimate is given.</Notice> : (
              <Table head={['Currency', 'Sample size', 'Median', 'P25 – P75', 'Range', 'Confidence']}>
                {res.result.results.map((s) => s.median == null ? (
                  <tr key={s.currency}><Td>{s.currency}</Td><Td>{s.sample_size}</Td><Td className="text-slate-500" >No estimate: {s.reason ?? 'insufficient data'}</Td><Td>—</Td><Td>—</Td><Td>—</Td></tr>
                ) : (
                  <tr key={s.currency}>
                    <Td>{s.currency}</Td><Td>{s.sample_size}</Td>
                    <Td className="font-medium">{formatMoney(s.median, s.currency)}</Td>
                    <Td>{formatMoney(s.p25, s.currency)} – {formatMoney(s.p75, s.currency)}</Td>
                    <Td>{formatMoney(s.min, s.currency)} – {formatMoney(s.max, s.currency)}</Td>
                    <Td><Badge color={s.confidence === 'moderate' ? 'blue' : 'amber'}>{s.confidence}</Badge></Td>
                  </tr>
                ))}
              </Table>
            )}
            <p className="text-xs text-slate-500">Method: {res.result.method}</p>
            <p className="text-xs font-medium text-slate-600">{res.result.disclaimer}</p>
          </>
        )}
      </div>
    </Card>
  )
}

export default function CareerPage() {
  const known = useApi<CareerPathInfo[]>('/skills/career-paths')
  const [recPaths, setRecPaths] = useState<string[]>([])
  const paths = [...new Set([...recPaths, ...(known.data?.map((p) => p.name) ?? [])])]
  return (
    <div className="space-y-6">
      <PageHeader title="Career intelligence" subtitle="Career paths, certifications, market demand and salary benchmarks — all computed from your data and stored listings." />
      {known.error && <ErrorAlert message={known.error} onRetry={known.reload} />}
      <Recommendations onLoaded={setRecPaths} />
      <Certifications paths={paths} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Market />
        <Salary />
      </div>
    </div>
  )
}
