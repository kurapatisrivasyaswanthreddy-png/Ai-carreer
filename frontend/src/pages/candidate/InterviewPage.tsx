import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, PageHeader, Spinner, StatusBadge, Table, Td, formatDate, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse } from '../../types/api'
import type { EvaluateResponse, InterviewQuestion, InterviewSession, StoredMatch } from '../../types/candidate'
import { AgentMeta, AgentWorking } from './AgentMeta'
import { FeedbackView } from './FeedbackView'

type GenerateResult = AgentResponse<{ session_id: string; preparation_tips: { tip: string; source: string }[] }> & { session: InterviewSession }

function QuestionCard({ q, onEvaluated }: { q: InterviewQuestion; onEvaluated: (q: InterviewQuestion, r: EvaluateResponse) => void }) {
  const [answer, setAnswer] = useState(q.answer ?? '')
  const evaluate = useAction(async () => (await api.post<EvaluateResponse>('/interview/evaluate', { question_id: q.id, answer: answer.trim() })).data)
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-500">Q{q.position + 1}</span>
        <Badge color="blue">{q.category}</Badge>
        {q.skill && <Badge>{q.skill}</Badge>}
        <Badge color="amber">{q.difficulty}</Badge>
        <span className="text-slate-400">source: {q.source}</span>
      </div>
      <p className="font-medium text-slate-900">{q.question}</p>
      <div className="mt-3">
        <Field label="Your answer" hint={`${answer.length}/10000`}>
          <textarea className={inputClass} rows={5} maxLength={10000} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        </Field>
        <div className="mt-2 flex items-center gap-2">
          <Button loading={evaluate.pending} disabled={!answer.trim()} onClick={async () => { const r = await evaluate.run(); if (r) onEvaluated(q, r) }}>
            {q.feedback ? 'Re-evaluate' : 'Evaluate answer'}
          </Button>
        </div>
        {evaluate.error && <div className="mt-2"><ErrorAlert message={evaluate.error} /></div>}
      </div>
      {q.feedback && <div className="mt-3"><FeedbackView f={q.feedback} /></div>}
    </li>
  )
}

export default function InterviewPage() {
  const history = useApi<InterviewSession[]>('/interview/history')
  const matches = useApi<StoredMatch[]>('/jobs/matches')
  const [role, setRole] = useState('Software Developer')
  const [jobId, setJobId] = useState('')
  const [count, setCount] = useState(8)
  const [gen, setGen] = useState<GenerateResult | null>(null)
  const [session, setSession] = useState<InterviewSession | null>(null)

  const generate = useAction(async () =>
    (await api.post<GenerateResult>('/interview/generate', { target_role: role.trim(), count, ...(jobId ? { job_id: jobId } : {}) })).data)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const res = await generate.run()
    if (res) {
      setGen(res)
      setSession(res.session)
      void history.reload()
    }
  }

  const onEvaluated = (q: InterviewQuestion, r: EvaluateResponse) => {
    if (!session) return
    const { question_id: _id, session_status, session_score, ...feedback } = r
    void _id
    setSession({
      ...session,
      status: session_status,
      overall_score: session_score,
      questions: session.questions.map((x) => (x.id === q.id ? { ...x, feedback, answer: x.answer } : x)),
    })
  }

  const answered = session?.questions.filter((q) => q.feedback).length ?? 0

  return (
    <div className="space-y-6">
      <PageHeader title="Mock interview" subtitle="Practise technical, HR and resume-based questions and get rubric feedback on each answer." />

      <Card title="Start a session">
        <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-[1fr_1fr_8rem_auto]">
          <Field label="Target role">
            <input className={inputClass} value={role} minLength={2} maxLength={200} required onChange={(e) => setRole(e.target.value)} />
          </Field>
          <Field label="Job (optional)">
            <select className={inputClass} value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">None</option>
              {matches.data?.map((m) => <option key={m.job_id} value={m.job_id}>{m.title} · {m.company}</option>)}
            </select>
          </Field>
          <Field label="Questions">
            <input type="number" min={3} max={15} className={inputClass} value={count} onChange={(e) => setCount(Math.min(15, Math.max(3, Number(e.target.value) || 3)))} />
          </Field>
          <div className="flex items-end"><Button type="submit" loading={generate.pending} disabled={role.trim().length < 2}>Generate</Button></div>
        </form>
        <div className="mt-3 space-y-3">
          {generate.pending && <AgentWorking label="The Interview agent is preparing questions…" />}
          {generate.error && <ErrorAlert message={generate.error} />}
          {gen && <AgentMeta response={gen} />}
          {gen && gen.result.preparation_tips.length > 0 && (
            <div className="rounded-lg border border-slate-200 p-3 text-sm">
              <p className="mb-1 font-medium">Preparation tips</p>
              <ul className="space-y-1">{gen.result.preparation_tips.map((t, i) => <li key={i}>{t.tip} <span className="text-xs text-slate-400">— {t.source}</span></li>)}</ul>
            </div>
          )}
        </div>
      </Card>

      {session && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">{session.target_role}</h2>
            <p className="text-sm text-slate-600">
              {answered}/{session.questions.length} answered · session score {session.overall_score ?? '—'} / 10 ·{' '}
              <Link to={`/candidate/interview/${session.id}`} className="text-indigo-600 hover:underline">View results</Link>
            </p>
          </div>
          <ol className="space-y-4">{session.questions.map((q) => <QuestionCard key={q.id} q={q} onEvaluated={onEvaluated} />)}</ol>
        </div>
      )}

      <Card title="History">
        {history.loading && !history.data ? <Spinner /> : history.error ? <ErrorAlert message={history.error} onRetry={history.reload} /> : !history.data?.length ? (
          <EmptyState title="No sessions yet" />
        ) : (
          <Table head={['Date', 'Role', 'Status', 'Answered', 'Score', '']}>
            {history.data.map((s) => (
              <tr key={s.id}>
                <Td>{formatDate(s.created_at, true)}</Td>
                <Td>{s.target_role}</Td>
                <Td><StatusBadge status={s.status} /></Td>
                <Td>{s.questions.filter((q) => q.feedback).length}/{s.questions.length}</Td>
                <Td>{s.overall_score ?? '—'}</Td>
                <Td>
                  <div className="flex gap-3">
                    <Link to={`/candidate/interview/${s.id}`} className="text-indigo-600 hover:underline">Results</Link>
                    {s.status !== 'completed' && <button type="button" className="text-indigo-600 hover:underline" onClick={() => { setGen(null); setSession(s); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Continue</button>}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
