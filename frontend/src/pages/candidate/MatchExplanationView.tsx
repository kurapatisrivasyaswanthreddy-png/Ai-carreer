import type { MatchExplanation } from '../../types/api'
import { ScoreBar } from '../../components/ui'
import { Chips } from './AgentMeta'
import { humanize } from './format'

/** Component bars, skill breakdown, formula and disclaimer for one match. */
export function MatchExplanationView({ explanation }: { explanation: MatchExplanation }) {
  const sk = explanation.skills
  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-3">
        {explanation.components.map((c) => (
          <div key={c.name}>
            <ScoreBar label={`${humanize(c.name)} (${Math.round(c.weight * 100)}%)`} value={Math.round(c.value * 1000) / 10} />
            <p className="mt-0.5 text-xs text-slate-500">+{c.contribution} pts · {c.reason}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><p className="mb-1 font-medium">Matched skills</p><Chips items={sk.matched} color="green" empty="None" /></div>
        <div>
          <p className="mb-1 font-medium">Partial</p>
          <Chips items={sk.partial.map((p) => `${p.skill} (via ${p.via.join(', ')})`)} color="amber" empty="None" />
        </div>
        <div><p className="mb-1 font-medium">Missing</p><Chips items={sk.missing} color="red" empty="None" /></div>
      </div>
      {sk.note && <p className="text-xs text-slate-500">{sk.note}</p>}
      <p className="text-xs text-slate-500">
        Formula: <code>{explanation.formula}</code> · embeddings: {explanation.embedding_model}
      </p>
      <p className="text-xs font-medium text-slate-600">{explanation.disclaimer}</p>
    </div>
  )
}
