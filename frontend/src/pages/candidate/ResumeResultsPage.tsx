import { RefreshCw, Star, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, Notice, PageHeader, ScoreBar, Spinner, StatCard, Table, Td, formatDate, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse } from '../../types/api'
import type { ParsedResume, ResumeAgentResult, ResumeAnalysisResponse, ResumeComparison, ResumeSummary } from '../../types/candidate'
import { AgentMeta, AgentWorking, Chips } from './AgentMeta'
import { ResumeCorrections } from './ResumeCorrections'
import { humanize } from './format'

function ListBlock({ title, items }: { title: string; items: string[] | undefined }) {
  return (
    <Card title={title}>
      {items && items.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {items.map((x, i) => (
            <li key={i} className="whitespace-pre-line">{x}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">None found.</p>
      )}
    </Card>
  )
}

function Extracted({ p }: { p: ParsedResume }) {
  const rows: [string, ReactNode][] = [
    ['Name', p.name || '—'],
    ['Email', p.email || '—'],
    ['Phone', p.phone || '—'],
    ['Experience', p.experience_months != null ? `${p.experience_months} months (${(p.experience_months / 12).toFixed(1)} years)` : '—'],
    ['Highest education', p.highest_education || '—'],
    ['Sections found', p.sections_found?.length ? p.sections_found.join(', ') : '—'],
  ]
  return (
    <Card title="Extracted details">
      <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-medium text-slate-500">{k}</dt>
            <dd className="text-slate-800">{v}</dd>
          </div>
        ))}
        <dt className="font-medium text-slate-500">Links</dt>
        <dd>
          {p.links?.length ? (
            <ul>
              {p.links.map((l) => (
                <li key={l}>
                  <a href={/^https?:\/\//.test(l) ? l : `https://${l}`} target="_blank" rel="noopener noreferrer" className="break-all text-indigo-600 hover:underline">{l}</a>
                </li>
              ))}
            </ul>
          ) : '—'}
        </dd>
      </dl>
      {p.summary && <p className="mt-4 whitespace-pre-line text-sm text-slate-700">{p.summary}</p>}
    </Card>
  )
}

function Compare({ resumeId, versions }: { resumeId: string; versions: number[] }) {
  const [from, setFrom] = useState(versions[1] ?? versions[0])
  const [to, setTo] = useState(versions[0])
  const [cmp, setCmp] = useState<ResumeComparison | null>(null)
  const action = useAction(async () => (await api.get<ResumeComparison>(`/resumes/${resumeId}/compare`, { params: { from_version: from, to_version: to } })).data)
  return (
    <Card title="Compare versions">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From">
          <select className={inputClass} value={from} onChange={(e) => setFrom(Number(e.target.value))}>
            {versions.map((v) => <option key={v} value={v}>v{v}</option>)}
          </select>
        </Field>
        <Field label="To">
          <select className={inputClass} value={to} onChange={(e) => setTo(Number(e.target.value))}>
            {versions.map((v) => <option key={v} value={v}>v{v}</option>)}
          </select>
        </Field>
        <Button variant="secondary" loading={action.pending} disabled={from === to} onClick={async () => setCmp((await action.run()) ?? null)}>
          Compare
        </Button>
      </div>
      {action.error && <div className="mt-3"><ErrorAlert message={action.error} /></div>}
      {cmp && (
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <p>
            Score: {cmp.scores.from ?? '—'} → {cmp.scores.to ?? '—'}{' '}
            <Badge color={cmp.score_change > 0 ? 'green' : cmp.score_change < 0 ? 'red' : 'gray'}>{cmp.score_change > 0 ? '+' : ''}{cmp.score_change}</Badge>
          </p>
          <p>Word count: {cmp.word_count.from ?? '—'} → {cmp.word_count.to ?? '—'}</p>
          <div><p className="mb-1 font-medium">Skills added</p><Chips items={cmp.skills_added} color="green" empty="None" /></div>
          <div><p className="mb-1 font-medium">Skills removed</p><Chips items={cmp.skills_removed} color="red" empty="None" /></div>
          <div><p className="mb-1 font-medium">Sections added</p><Chips items={cmp.sections_added} color="green" empty="None" /></div>
          <div><p className="mb-1 font-medium">Sections removed</p><Chips items={cmp.sections_removed} color="red" empty="None" /></div>
        </div>
      )}
    </Card>
  )
}

export default function ResumeResultsPage() {
  const { resumeId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const version = params.get('version')
  const url = `/resumes/${resumeId}/analysis${version ? `?version=${encodeURIComponent(version)}` : ''}`
  const res = useApi<ResumeAnalysisResponse>(url)
  const list = useApi<ResumeSummary[]>('/resumes')
  const [agentRun, setAgentRun] = useState<AgentResponse<ResumeAgentResult> | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const resume = list.data?.find((r) => r.id === resumeId)
  const versions = resume ? [...resume.versions].map((v) => v.version).sort((a, b) => b - a) : []
  const currentVersion = res.data?.version.version ?? (version ? Number(version) : resume?.current_version)

  const reanalyze = useAction(async () => (await api.post<AgentResponse<ResumeAgentResult>>(`/resumes/${resumeId}/analyze`, null, { params: currentVersion ? { version: currentVersion } : {} })).data)
  const primary = useAction(async () => api.post(`/resumes/${resumeId}/primary`))
  const remove = useAction(async () => api.delete(`/resumes/${resumeId}`))

  const onReanalyze = async () => {
    const out = await reanalyze.run()
    if (out) {
      setAgentRun(out)
      void res.reload()
      void list.reload()
    }
  }

  const actions = (
    <>
      <Button variant="secondary" loading={reanalyze.pending} onClick={onReanalyze}>
        <RefreshCw className="size-4" aria-hidden /> Re-analyse
      </Button>
      {resume && !resume.is_primary && (
        <Button variant="secondary" loading={primary.pending} onClick={async () => { if (await primary.run()) void list.reload() }}>
          <Star className="size-4" aria-hidden /> Set as primary
        </Button>
      )}
      <Button variant="danger" onClick={() => setConfirmDelete(true)}>
        <Trash2 className="size-4" aria-hidden /> Delete
      </Button>
    </>
  )

  const header = (
    <PageHeader
      title={resume?.title ?? 'Resume analysis'}
      subtitle={<Link to="/candidate/resume" className="text-indigo-600 hover:underline">← All resumes</Link>}
      actions={actions}
    />
  )

  const banners = (
    <div className="space-y-3">
      {confirmDelete && (
        <div role="alertdialog" aria-label="Confirm delete" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <p>Delete this resume and all its versions and files permanently? This cannot be undone.</p>
          <div className="mt-3 flex gap-2">
            <Button variant="danger" loading={remove.pending} onClick={async () => { if (await remove.run()) navigate('/candidate/resume') }}>Yes, delete</Button>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {[reanalyze.error, primary.error, remove.error].filter(Boolean).map((e) => <ErrorAlert key={e} message={e as string} />)}
      {reanalyze.pending && <AgentWorking label="Re-analysing your resume…" />}
      {agentRun && <AgentMeta response={agentRun} />}
      {versions.length > 1 && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="ver" className="text-slate-600">Viewing version</label>
          <select id="ver" className={`${inputClass} w-auto`} value={currentVersion ?? ''} onChange={(e) => setParams({ version: e.target.value })}>
            {versions.map((v) => <option key={v} value={v}>v{v}</option>)}
          </select>
        </div>
      )}
    </div>
  )

  if (res.loading && !res.data) return <>{header}<Spinner label="Loading analysis" /></>
  if (res.error || !res.data)
    return (
      <div className="space-y-4">
        {header}
        {banners}
        <ErrorAlert message={res.error ?? 'No analysis found.'} onRetry={res.reload} />
        {res.error?.includes('not been analysed') && <Notice>Use “Re-analyse” to analyse this version.</Notice>}
      </div>
    )

  const { parsed, analysis } = res.data
  const skills = parsed.skills ?? []

  return (
    <div className="space-y-6">
      {header}
      {banners}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Resume score" value={`${analysis.score} / ${analysis.max_score}`} hint={`Version ${res.data.version.version} · analysed ${formatDate(analysis.analyzed_at, true)}`} />
        <StatCard label="Completeness" value={`${analysis.completeness}%`} hint="Share of key sections present" />
        <StatCard label="Skills recognised" value={skills.length} />
      </div>
      <Notice>{analysis.disclaimer}</Notice>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Score breakdown">
          <Table head={['Component', 'Earned', 'Weight', 'Reason']}>
            {analysis.components.map((c) => (
              <tr key={c.component}>
                <Td className="font-medium">{humanize(c.component)}</Td>
                <Td>{c.earned}</Td>
                <Td>{c.weight}</Td>
                <Td className="text-xs">{c.reason}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Missing sections & recommendations">
          <p className="mb-2 text-sm font-medium text-slate-700">Missing sections</p>
          <Chips items={analysis.missing_sections} color="amber" empty="None — all key sections present." />
          <p className="mb-2 mt-4 text-sm font-medium text-slate-700">Recommendations</p>
          {analysis.recommendations.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
              {analysis.recommendations.map((r) => <li key={r}>{r}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No recommendations.</p>
          )}
        </Card>

        <Extracted p={parsed} />

        <Card title="Skills">
          {skills.length === 0 ? (
            <p className="text-sm text-slate-500">No skills recognised.</p>
          ) : (
            <ul className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
              {skills.map((s) => (
                <li key={s.name}>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium text-slate-900">{s.name}</span>
                    <Badge>{s.category}</Badge>
                    <span className="ml-auto text-xs text-slate-500">{Math.round(s.confidence * 100)}% confidence</span>
                  </div>
                  <ScoreBar value={s.confidence * 100} />
                  {s.evidence && <p className="mt-1 text-xs italic text-slate-500">“{s.evidence}”</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Experience">
          {parsed.experience?.length ? (
            <ul className="space-y-4">
              {parsed.experience.map((x, i) => (
                <li key={i} className="text-sm">
                  <p className="font-medium text-slate-900">{x.title_line}</p>
                  <p className="text-xs text-slate-500">{x.dates ?? 'dates not detected'}{x.months != null && ` · ${x.months} months`}</p>
                  {x.bullets.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-slate-700">
                      {x.bullets.map((b, j) => <li key={j}>{b}</li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No experience entries found.</p>
          )}
        </Card>

        <Card title="Education">
          {parsed.education?.length ? (
            <ul className="space-y-2 text-sm">
              {parsed.education.map((e, i) => (
                <li key={i}>
                  <span className="font-medium">{e.degree}</span>{e.year && <span className="text-slate-500"> · {e.year}</span>}
                  <p className="text-slate-600">{e.text}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No recognised degree found.</p>
          )}
        </Card>

        <ListBlock title="Projects" items={parsed.projects} />
        <ListBlock title="Certifications" items={parsed.certifications} />
        <ListBlock title="Achievements" items={parsed.achievements} />
      </div>

      <ResumeCorrections
        key={`${res.data.version.id}-${analysis.analyzed_at ?? ''}`}
        resumeId={resumeId}
        version={res.data.version.version}
        parsed={parsed}
        onSaved={(out) => res.setData({ ...res.data!, parsed: out.parsed, analysis: out.analysis })}
      />

      {versions.length > 1 ? <Compare resumeId={resumeId} versions={versions} /> : (
        <EmptyState title="Only one version">Upload a new version from the resume analyzer to compare versions.</EmptyState>
      )}
    </div>
  )
}
