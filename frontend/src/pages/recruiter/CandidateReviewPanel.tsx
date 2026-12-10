/** Agent 9 decision-support panel (GET /recruiter/jobs/{job_id}/candidates). Never selects or rejects anyone. */
import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, Notice, ScoreBar, StatusBadge } from '../../components/ui'
import { api, getErrorMessage } from '../../services/api'
import type { AgentResponse } from '../../types/api'
import type { CandidateReview, ReviewCandidate } from '../../types/staff'
import { LoadError } from './staffUi'

function CandidateBlock({ c, link }: { c: ReviewCandidate; link?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-slate-900">
          {link ? <Link to={link} className="text-indigo-700 underline">{c.candidate_name}</Link> : c.candidate_name}
        </p>
        <div className="flex items-center gap-2">
          <StatusBadge status={c.status} />
          {c.match && <Badge color="blue">Compatibility {c.match.final_score.toFixed(1)} / 100</Badge>}
        </div>
      </div>
      {c.match ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <ScoreBar label="Semantic similarity (50%)" value={c.match.semantic_similarity * 100} />
          <ScoreBar label="Skill coverage (30%)" value={c.match.skill_coverage * 100} />
          <ScoreBar label="Experience relevance (20%)" value={c.match.experience_relevance * 100} />
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-500">No compatibility score: no analysed resume is attached.</p>
      )}
      {c.summary.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {c.summary.map((s, i) => <li key={i}>{s}</li>)}
        </ul>
      )}
      {c.evidence.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Resume evidence for matched skills ({c.evidence.length})</summary>
          <ul className="mt-2 space-y-1">
            {c.evidence.map((e) => (
              <li key={e.skill}>
                <span className="font-medium">{e.skill}</span>: <span className="text-slate-600">{e.resume_excerpt ? `“${e.resume_excerpt}”` : 'no excerpt recorded'}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

/**
 * Runs the Recruiter & HR Intelligence agent for a job. With `applicationId` only that applicant is shown.
 * `linkFor` builds a details link for each candidate in the full list.
 */
export function CandidateReviewPanel({ jobId, applicationId, linkFor }: { jobId: string; applicationId?: string; linkFor?: (applicationId: string) => string }) {
  const [res, setRes] = useState<AgentResponse<CandidateReview> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const run = async () => {
    setPending(true)
    setError(null)
    try {
      const r = await api.get<AgentResponse<CandidateReview>>(`/recruiter/jobs/${jobId}/candidates`)
      setRes(r.data)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setPending(false)
    }
  }

  const list = res ? (applicationId ? res.result.candidates.filter((c) => c.application_id === applicationId) : res.result.candidates) : []

  return (
    <Card
      title={<span className="inline-flex items-center gap-2"><Sparkles className="size-4 text-indigo-600" aria-hidden /> AI candidate review</span>}
      actions={<Button variant="secondary" onClick={run} loading={pending}>{res ? 'Run again' : 'Run review'}</Button>}
    >
      <p className="text-sm text-slate-600">
        Decision support only. The agent summarises resume evidence and compatibility. It does not reject or select candidates; people make those decisions.
      </p>
      {error && <div className="mt-3"><LoadError message={error} onRetry={run} /></div>}
      {res && (
        <div className="mt-4 space-y-3">
          {res.result.notes.map((n, i) => <Notice key={i}>{n}</Notice>)}
          {res.warnings.map((w, i) => <Notice key={`w${i}`} tone="warning">{w}</Notice>)}
          {res.validation.map((v, i) => (
            <Notice key={`v${i}`} tone="warning">Validation ({v.severity}): {v.message}</Notice>
          ))}
          {list.length === 0 ? (
            <EmptyState title={applicationId ? 'This applicant was not included in the review' : 'No applicants to review'}>
              {applicationId ? 'Saved or withdrawn applications are not reviewed.' : 'Applications appear here once candidates apply.'}
            </EmptyState>
          ) : (
            list.map((c, i) => (
              <div key={c.application_id}>
                {!applicationId && <p className="mb-1 text-xs text-slate-500">Position {i + 1} by compatibility</p>}
                <CandidateBlock c={c} link={linkFor?.(c.application_id)} />
              </div>
            ))
          )}
          <p className="text-xs text-slate-500">
            Agent confidence {Math.round(res.confidence * 100)}% · {res.evidence.length} evidence source{res.evidence.length === 1 ? '' : 's'} · workflow {res.workflow.id.slice(0, 8)}
          </p>
        </div>
      )}
    </Card>
  )
}
