import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Badge, Button, Card, Field, Notice, PageHeader, Spinner, inputClass } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api, getErrorMessage } from '../../services/api'
import type { Company } from '../../types/staff'
import { LoadError } from './staffUi'

const optionalText = (max: number) => z.string().trim().max(max, `At most ${max} characters`)

const schema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters').max(200, 'At most 200 characters'),
  website: z
    .string()
    .trim()
    .refine((v) => v === '' || /^https?:\/\/\S+\.\S+/.test(v), 'Enter a full URL starting with http:// or https://'),
  industry: optionalText(120),
  location: optionalText(200),
  description: optionalText(5000),
  hr_contact_email: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address'),
})
type CompanyForm = z.infer<typeof schema>

const toForm = (c: Company | null): CompanyForm => ({
  name: c?.name ?? '',
  website: c?.website ?? '',
  industry: c?.industry ?? '',
  location: c?.location ?? '',
  description: c?.description ?? '',
  hr_contact_email: c?.hr_contact_email ?? '',
})

export default function CompanyPage() {
  const { data, error, loading, reload, setData } = useApi<Company | null>('/recruiter/company')
  const [serverError, setServerError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CompanyForm>({ resolver: zodResolver(schema), defaultValues: toForm(null) })

  useEffect(() => {
    if (!loading && !error) reset(toForm(data))
  }, [data, loading, error, reset])

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null)
    setSaved(false)
    const nullIfEmpty = (v: string) => (v === '' ? null : v)
    try {
      const res = await api.put<Company>('/recruiter/company', {
        name: values.name,
        website: nullIfEmpty(values.website),
        industry: nullIfEmpty(values.industry),
        location: nullIfEmpty(values.location),
        description: nullIfEmpty(values.description),
        hr_contact_email: nullIfEmpty(values.hr_contact_email),
      })
      setData(res.data)
      setSaved(true)
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  })

  const err = (k: keyof CompanyForm) => errors[k]?.message && <span className="mt-1 block text-xs text-rose-600">{errors[k]?.message}</span>

  return (
    <>
      <PageHeader
        title="Company profile"
        subtitle="Jobs you post and the applicants you see are scoped to this company."
        actions={data ? (data.is_verified ? <Badge color="green">Verified company</Badge> : <Badge color="amber">Not verified yet</Badge>) : undefined}
      />
      {loading ? (
        <Spinner />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <Card>
          {!data && (
            <div className="mb-4">
              <Notice>You have not set up a company yet. Saving this form creates it and links it to your account. If your company already exists, ask an administrator to add you.</Notice>
            </div>
          )}
          {data && !data.is_verified && (
            <div className="mb-4">
              <Notice tone="warning">An administrator has not verified this company yet. Your jobs are shown as unverified to candidates until then.</Notice>
            </div>
          )}
          <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name">
              <input className={inputClass} {...register('name')} aria-invalid={!!errors.name} />
              {err('name')}
            </Field>
            <Field label="Website">
              <input className={inputClass} type="url" placeholder="https://example.com" {...register('website')} aria-invalid={!!errors.website} />
              {err('website')}
            </Field>
            <Field label="Industry">
              <input className={inputClass} {...register('industry')} />
              {err('industry')}
            </Field>
            <Field label="Location">
              <input className={inputClass} {...register('location')} />
              {err('location')}
            </Field>
            <Field label="HR contact email" hint="Shown to candidates in official communication.">
              <input className={inputClass} type="email" {...register('hr_contact_email')} aria-invalid={!!errors.hr_contact_email} />
              {err('hr_contact_email')}
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description">
                <textarea className={inputClass} rows={5} {...register('description')} />
                {err('description')}
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button type="submit" loading={isSubmitting} disabled={!isDirty && !!data}>
                {data ? 'Save changes' : 'Create company'}
              </Button>
              {saved && <span className="text-sm text-emerald-700" role="status">Saved.</span>}
            </div>
            {serverError && (
              <div className="sm:col-span-2">
                <LoadError message={serverError} />
              </div>
            )}
          </form>
        </Card>
      )}
    </>
  )
}
