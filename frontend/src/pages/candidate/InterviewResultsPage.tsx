import { Link, useParams } from 'react-router'
import { Badge, Card, ErrorAlert, Notice, PageHeader, ScoreBar, Spinner, StatCard, StatusBadge, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { InterviewSession } from '../../types/candidate'
import { FeedbackView } from './FeedbackView'

export default function InterviewResultsPage() {
  const { sessionId = '' } = useParams()
  const { data, error, loading, reload } = useApi<InterviewSession>(`/interview/sessions/${sessionId}`)

  if (loading && !data) return <Spinner label="Loading session" />
  if (error || !data) return <ErrorAlert message={error ?? 'Session not found.'} onRetry={reload} />

  const answered = data.questions.filter((q) => q.feedback).length
  const byCategory = Object.entries(data.summary?.by_category ?? {})

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Interview results: ${data.target_role}`}
        subtitle={<><Link to="/candidate/interview" className="text-indigo-600 hover:underline">← Mock interviews</Link> · {formatDate(data.created_at, true)}</>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Overall score" value={data.overall_score != null ? `${data.overall_score} / 10` : '—'} hint="Average of evaluated answers" />
        <StatCard label="Answered" value={`${answered} / ${data.questions.length}`} />
        <StatCard label="Status" value={<StatusBadge status={data.status} />} />
      </div>

      {answered === 0 ? (
        <Notice>No answers have been evaluated yet. <Link to="/candidate/interview" className="underline">Continue the session</Link> to get feedback.</Notice>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Score by category">
            <div className="space-y-3">{byCategory.map(([c, s]) => <ScoreBar key={c} label={c} value={s} max={10} />)}</div>
          </Card>
          <Card title="Focus areas">
            {data.summary?.focus_areas.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{data.summary.focus_areas.map((f) => <li key={f}>{f}</li>)}</ul>
            ) : <p className="text-sm text-slate-500">No specific focus areas — your weakest answers covered their key points.</p>}
          </Card>
        </div>
      )}

      <Card title="Questions">
        <ol className="space-y-5">
          {data.questions.map((q) => (
            <li key={q.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-500">Q{q.position + 1}</span>
                <Badge color="blue">{q.category}</Badge>
                {q.skill && <Badge>{q.skill}</Badge>}
                <Badge color="amber">{q.difficulty}</Badge>
              </div>
              <p className="font-medium text-slate-900">{q.question}</p>
              {q.answer ? <p className="whitespace-pre-line rounded-lg border border-slate-200 p-3 text-sm text-slate-700">{q.answer}</p> : <p className="text-sm text-slate-500">Not answered.</p>}
              {q.feedback && <FeedbackView f={q.feedback} />}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
