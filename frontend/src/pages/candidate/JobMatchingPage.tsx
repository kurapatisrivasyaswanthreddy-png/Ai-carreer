import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, EmptyState, ErrorAlert, Notice, PageHeader, ScoreBar, Spinner, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AgentResponse, Match } from '../../types/api'
import type { MatchResult, StoredMatch } from '../../types/candidate'
import { AgentMeta, AgentWorking } from './AgentMeta'
import { MatchExplanationView } from './MatchExplanationView'

function MatchList({ matches }: { matches: (Match & { updated_at?: string })[] }) {
  return (
    <ol className="space-y-4">
      {matches.map((m, i) => (
        <li key={m.job_id}>
          <Card>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-500">#{m.rank ?? i + 1}</p>
                <Link to={`/candidate/jobs/${m.job_id}`} className="font-semibold text-slate-900 hover:text-indigo-600">{m.title}</Link>
                <p className="text-sm text-slate-600">{m.company}{m.location && ` · ${m.location}`}</p>
              </div>
              <div className="w-40 text-right">
                <p className="text-2xl font-bold text-slate-900">{m.final_score}</p>
                <ScoreBar value={m.final_score} />
                {m.updated_at && <p className="mt-1 text-xs text-slate-400">updated {formatDate(m.updated_at)}</p>}
              </div>
            </div>
            <MatchExplanationView explanation={m.explanation} />
          </Card>
        </li>
      ))}
    </ol>
  )
}

export default function JobMatchingPage() {
  const stored = useApi<StoredMatch[]>('/jobs/matches')
  const [run, setRun] = useState<AgentResponse<MatchResult> | null>(null)
  const match = useAction(async () => (await api.post<AgentResponse<MatchResult>>('/jobs/match', {})).data)

  const onRun = async () => {
    const res = await match.run()
    if (res) {
      setRun(res)
      void stored.reload()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Job matching"
        subtitle="Explainable compatibility between your primary resume and open jobs."
        actions={<Button loading={match.pending} onClick={onRun}><Sparkles className="size-4" aria-hidden /> Run matching</Button>}
      />
      <Notice>Compatibility describes profile–job fit. It is not the probability of being hired.</Notice>
      {match.pending && <AgentWorking label="The matching agent is embedding and scoring jobs…" />}
      {match.error && <ErrorAlert message={match.error} />}

      {run ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Formula: <code>{run.result.formula}</code> · embeddings: {run.result.embedding_model}
          </p>
          <p className="text-xs font-medium text-slate-600">{run.result.disclaimer}</p>
          <AgentMeta response={run} />
          {run.result.matches.length === 0 ? <EmptyState title="No open jobs to match against" /> : <MatchList matches={run.result.matches} />}
        </div>
      ) : stored.loading && !stored.data ? (
        <Spinner label="Loading stored matches" />
      ) : stored.error ? (
        <ErrorAlert message={stored.error} onRetry={stored.reload} />
      ) : !stored.data?.length ? (
        <EmptyState title="No matches yet">
          Upload a resume on the <Link to="/candidate/resume" className="text-indigo-600 hover:underline">resume analyzer</Link>, then press “Run matching”.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Your stored matches (from the last run). Press “Run matching” to refresh.</p>
          <MatchList matches={stored.data} />
        </div>
      )}
    </div>
  )
}
