import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, Card, ErrorAlert, Field, Notice, PageHeader, Spinner, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { Profile, SkillRef } from '../../types/candidate'
import { TagInput } from './TagInput'

const optionalNumber = (min: number, max: number, int = false) =>
  z.string().refine((v) => v.trim() === '' || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max && (!int || Number.isInteger(Number(v)))), {
    message: `Must be ${int ? 'a whole number ' : ''}between ${min} and ${max}`,
  })
const optionalUrl = z.string().refine((v) => v.trim() === '' || /^https?:\/\/[^\s.]+\.\S+$/.test(v.trim()), { message: 'Enter a full URL starting with https://' })

const schema = z.object({
  full_name: z.string().trim().min(2, 'At least 2 characters').max(120),
  headline: z.string().max(200),
  phone: z.string().max(40),
  location: z.string().max(200),
  years_experience: optionalNumber(0, 60),
  education_level: z.string().max(80),
  career_goals: z.string().max(2000),
  weekly_study_hours: optionalNumber(2, 60, true),
  linkedin_url: optionalUrl,
  github_url: optionalUrl,
})
type FormValues = z.infer<typeof schema>

const str = (v: string | number | null | undefined) => (v == null ? '' : String(v))
const orNull = (v: string) => (v.trim() === '' ? null : v.trim())

function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [roles, setRoles] = useState<string[]>(profile.target_roles ?? [])
  const [saved, setSaved] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: profile.full_name, headline: str(profile.headline), phone: str(profile.phone), location: str(profile.location),
      years_experience: str(profile.years_experience), education_level: str(profile.education_level), career_goals: str(profile.career_goals),
      weekly_study_hours: str(profile.weekly_study_hours), linkedin_url: str(profile.linkedin_url), github_url: str(profile.github_url),
    },
  })
  const save = useAction(async (body: Record<string, unknown>) => (await api.patch<Profile>('/profile', body)).data)

  const onSubmit = handleSubmit(async (v) => {
    setSaved(false)
    const res = await save.run({
      full_name: v.full_name.trim(), headline: orNull(v.headline), phone: orNull(v.phone), location: orNull(v.location),
      years_experience: v.years_experience.trim() ? Number(v.years_experience) : null, education_level: orNull(v.education_level),
      career_goals: orNull(v.career_goals), weekly_study_hours: v.weekly_study_hours.trim() ? Number(v.weekly_study_hours) : null,
      linkedin_url: orNull(v.linkedin_url), github_url: orNull(v.github_url), target_roles: roles,
    })
    if (res) {
      setSaved(true)
      onSaved(res)
    }
  })

  const err = (k: keyof FormValues) => errors[k] && <span role="alert" className="mt-1 block text-xs text-rose-600">{errors[k]?.message}</span>
  const input = (k: keyof FormValues, label: string, type = 'text', hint?: string) => (
    <div>
      <Field label={label} hint={hint}>
        <input type={type} className={inputClass} aria-invalid={!!errors[k]} {...register(k)} />
      </Field>
      {err(k)}
    </div>
  )

  return (
    <Card title="Profile">
      <form onSubmit={onSubmit} noValidate className="grid gap-4 md:grid-cols-2">
        {input('full_name', 'Full name')}
        {input('headline', 'Headline', 'text', 'e.g. Junior backend developer')}
        {input('phone', 'Phone', 'tel')}
        {input('location', 'Location')}
        {input('years_experience', 'Years of experience', 'number')}
        {input('education_level', 'Education level', 'text', 'e.g. bachelor')}
        {input('weekly_study_hours', 'Weekly study hours', 'number', 'Used for roadmap planning (2–60)')}
        <div />
        {input('linkedin_url', 'LinkedIn URL', 'url')}
        {input('github_url', 'GitHub URL', 'url')}
        <div className="md:col-span-2"><TagInput label="Target roles" value={roles} onChange={setRoles} max={10} placeholder="Add a role and press Enter" /></div>
        <div className="md:col-span-2">
          <Field label="Career goals">
            <textarea rows={4} className={inputClass} aria-invalid={!!errors.career_goals} {...register('career_goals')} />
          </Field>
          {err('career_goals')}
        </div>
        <div className="flex items-center gap-3 md:col-span-2">
          <Button type="submit" loading={isSubmitting || save.pending}>Save profile</Button>
          {saved && <span className="text-sm text-emerald-700">Profile saved.</span>}
        </div>
        {save.error && <div className="md:col-span-2"><ErrorAlert message={save.error} /></div>}
      </form>
    </Card>
  )
}

function SkillsEditor({ initial }: { initial: string[] }) {
  const [skills, setSkills] = useState(initial)
  const [query, setQuery] = useState('')
  const [unrecognised, setUnrecognised] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const suggestions = useApi<SkillRef[]>(query.trim().length >= 2 ? `/skills?q=${encodeURIComponent(query.trim())}` : null)
  const save = useAction(async () => (await api.put<{ skills: string[]; unrecognised: string[] }>('/profile/skills', { skills })).data)

  const onSave = async () => {
    setSaved(false)
    const res = await save.run()
    if (res) {
      setSkills(res.skills)
      setUnrecognised(res.unrecognised)
      setSaved(true)
    }
  }

  return (
    <Card title="Skills">
      <p className="mb-3 text-sm text-slate-600">Skills from your resume and the ones you add here are used for matching and gap analysis. Use standard names; suggestions come from the skill catalogue.</p>
      <TagInput
        label="Your skills"
        value={skills}
        onChange={setSkills}
        max={100}
        suggestions={suggestions.data?.slice(0, 20).map((s) => s.name) ?? []}
        onQueryChange={setQuery}
        placeholder="Start typing a skill…"
      />
      <div className="mt-3 flex items-center gap-3">
        <Button loading={save.pending} onClick={onSave}>Save skills</Button>
        {saved && <span className="text-sm text-emerald-700">Skills saved.</span>}
      </div>
      <div className="mt-3 space-y-2">
        {save.error && <ErrorAlert message={save.error} />}
        {unrecognised.length > 0 && <Notice tone="warning">Not recognised (not in the skill catalogue, so not saved): {unrecognised.join(', ')}</Notice>}
      </div>
    </Card>
  )
}

export default function ProfilePage() {
  const profile = useApi<Profile>('/profile')
  if (profile.loading && !profile.data) return <Spinner label="Loading profile" />
  if (profile.error || !profile.data) return <ErrorAlert message={profile.error ?? 'Could not load profile.'} onRetry={profile.reload} />
  const p = profile.data
  return (
    <div className="space-y-6">
      <PageHeader title="My profile" subtitle={p.email} />
      <ProfileForm profile={p} onSaved={(np) => profile.setData({ ...p, ...np })} />
      <SkillsEditor initial={p.skills ?? []} />
    </div>
  )
}
