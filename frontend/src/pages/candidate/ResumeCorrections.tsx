import { useState, type FormEvent } from 'react'
import { Button, Card, ErrorAlert, Field, Notice, inputClass } from '../../components/ui'
import { useAction } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { ParsedResume, ResumeScoring } from '../../types/candidate'
import { TagInput } from './TagInput'

const EDUCATION = ['doctorate', 'master', 'bachelor', 'diploma', 'secondary'] as const

interface Props {
  resumeId: string
  version: number
  parsed: ParsedResume
  onSaved: (res: { parsed: ParsedResume; analysis: ResumeScoring }) => void
}

/** Lets the candidate fix parser mistakes; the backend re-scores with corrections applied. */
export function ResumeCorrections({ resumeId, version, parsed, onSaved }: Props) {
  const [name, setName] = useState(parsed.name ?? '')
  const [email, setEmail] = useState(parsed.email ?? '')
  const [phone, setPhone] = useState(parsed.phone ?? '')
  const [summary, setSummary] = useState(parsed.summary ?? '')
  const [months, setMonths] = useState(parsed.experience_months != null ? String(parsed.experience_months) : '')
  const [education, setEducation] = useState(parsed.highest_education ?? '')
  const [skills, setSkills] = useState<string[]>((parsed.skills ?? []).map((s) => s.name))
  const [saved, setSaved] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const save = useAction(async (body: Record<string, unknown>) => {
    const { data } = await api.patch<{ parsed: ParsedResume; analysis: ResumeScoring }>(`/resumes/${resumeId}/corrections`, body, { params: { version } })
    return data
  })

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    const body: Record<string, unknown> = { skills }
    if (name.trim() !== (parsed.name ?? '')) body.name = name.trim() || null
    if (email.trim() !== (parsed.email ?? '')) body.email = email.trim() || null
    if (phone.trim() !== (parsed.phone ?? '')) body.phone = phone.trim() || null
    if (summary.trim() !== (parsed.summary ?? '')) body.summary = summary.trim() || null
    if (education !== (parsed.highest_education ?? '')) body.highest_education = education || null
    if (months !== (parsed.experience_months != null ? String(parsed.experience_months) : '')) {
      const n = Number(months)
      if (months && (!Number.isInteger(n) || n < 0 || n > 720)) return setLocalError('Experience must be a whole number of months between 0 and 720.')
      body.experience_months = months ? n : null
    }
    setLocalError(null)
    const res = await save.run(body)
    if (res) {
      setSaved(true)
      onSaved(res)
    }
  }

  return (
    <Card title="Correct the extracted data">
      <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
        <Field label="Name">
          <input className={inputClass} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email">
          <input type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Phone">
          <input className={inputClass} value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="Total experience (months)">
          <input type="number" min={0} max={720} className={inputClass} value={months} onChange={(e) => setMonths(e.target.value)} />
        </Field>
        <Field label="Highest education">
          <select className={inputClass} value={education} onChange={(e) => setEducation(e.target.value)}>
            <option value="">Not detected</option>
            {EDUCATION.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </Field>
        <div className="md:col-span-2">
          <Field label="Summary">
            <textarea className={inputClass} rows={4} maxLength={3000} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <TagInput label="Skills" value={skills} onChange={setSkills} max={100} placeholder="Add a skill and press Enter" />
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="submit" loading={save.pending}>
            Save corrections &amp; re-score
          </Button>
          {saved && <span className="text-sm text-emerald-700">Saved. The score below reflects your corrections.</span>}
        </div>
      </form>
      <div className="mt-3 space-y-2">
        {localError && <ErrorAlert message={localError} />}
        {save.error && <ErrorAlert message={save.error} />}
        <Notice>Corrected skills are marked as confirmed by you (confidence 100%).</Notice>
      </div>
    </Card>
  )
}
