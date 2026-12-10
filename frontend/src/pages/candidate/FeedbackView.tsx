import { ScoreBar } from '../../components/ui'
import type { AnswerFeedback } from '../../types/candidate'
import { humanize } from './format'

const CRITERIA = ['technical_accuracy', 'relevance', 'clarity', 'completeness', 'problem_solving'] as const

/** Rubric scores (0–10) and points for one evaluated answer. */
export function FeedbackView({ f }: { f: AnswerFeedback }) {
  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-3 text-sm">
      <p className="font-semibold text-slate-900">Overall: {f.overall} / 10</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {CRITERIA.map((c) => <ScoreBar key={c} label={humanize(c)} value={f[c]} max={10} />)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="font-medium text-emerald-700">Covered points</p>
          {f.covered_points.length ? <ul className="list-disc pl-5">{f.covered_points.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-slate-500">None</p>}
        </div>
        <div>
          <p className="font-medium text-rose-700">Missed points</p>
          {f.missed_points.length ? <ul className="list-disc pl-5">{f.missed_points.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-slate-500">None</p>}
        </div>
      </div>
      {f.suggestions.length > 0 && (
        <div><p className="font-medium">Suggestions</p><ul className="list-disc pl-5">{f.suggestions.map((s) => <li key={s}>{s}</li>)}</ul></div>
      )}
      <p className="text-xs text-slate-400">Evaluator {f.evaluator_version}. Rubric-based guidance, not a hiring assessment.</p>
    </div>
  )
}
