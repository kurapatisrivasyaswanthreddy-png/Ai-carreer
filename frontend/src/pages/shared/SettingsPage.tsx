import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { FormError } from '../../components/AuthCard'
import { FormField } from '../../components/FormField'
import { Button, Card, ErrorAlert, Field, inputClass, PageHeader, Spinner, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { api, getErrorMessage, tokenStore } from '../../services/api'
import type { TokenResponse } from '../../types/auth'

const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password'),
    new_password: z
      .string()
      .min(8, 'Use at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    confirm_password: z.string(),
  })
  .refine((v) => v.new_password === v.confirm_password, { path: ['confirm_password'], message: 'Passwords do not match' })
  .refine((v) => v.new_password !== v.current_password, { path: ['new_password'], message: 'Choose a password different from the current one' })
type PasswordForm = z.infer<typeof passwordSchema>

type ConsentType = 'ai_processing' | 'profile_visible_to_recruiters' | 'training_data_use' | 'email_communication'
interface Consent { consent_type: ConsentType; granted: boolean | null; updated_at: string | null }

const CONSENT_INFO: Record<ConsentType, { title: string; text: string }> = {
  ai_processing: {
    title: 'AI processing',
    text: 'Allows the AI agents to analyse your resume and profile (scores, matching, skill gaps, roadmaps, interview feedback). Withdrawing it stops new AI analysis of your data.',
  },
  profile_visible_to_recruiters: {
    title: 'Profile visible to recruiters',
    text: 'Lets recruiters see your candidate profile when searching for candidates. Recruiters still see the applications you submit to their jobs.',
  },
  training_data_use: {
    title: 'Use my data to improve models',
    text: 'Allows feedback and corrections you submit to be considered for future training datasets. Feedback is only used after an administrator reviews and accepts it.',
  },
  email_communication: {
    title: 'Email communication',
    text: 'Allows the platform to email you about applications, interviews and offers.',
  },
}

function ChangePassword() {
  const { refreshUser } = useAuth()
  const [serverError, setServerError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema) })
  const onSubmit = handleSubmit(async ({ current_password, new_password }) => {
    setServerError(null)
    setDone(false)
    try {
      const { data } = await api.post<TokenResponse>('/auth/change-password', { current_password, new_password })
      tokenStore.set(data.access_token)
      await refreshUser()
      reset()
      setDone(true)
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  })
  return (
    <Card title="Change password">
      <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
        <FormError message={serverError} />
        <FormField label="Current password" type="password" autoComplete="current-password" error={errors.current_password?.message} {...register('current_password')} />
        <FormField label="New password" type="password" autoComplete="new-password" error={errors.new_password?.message} {...register('new_password')} />
        <FormField label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm_password?.message} {...register('confirm_password')} />
        <p className="text-xs text-slate-500">At least 8 characters with a letter and a number. Other sessions are signed out.</p>
        <Button type="submit" loading={isSubmitting}>Update password</Button>
        {done && <p role="status" className="text-sm text-emerald-700">Password updated. Other sessions have been signed out.</p>}
      </form>
    </Card>
  )
}

function Sessions() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const out = useAction(async () => {
    await api.post('/auth/logout-all')
    await logout()
    navigate('/login', { replace: true })
  })
  return (
    <Card title="Sessions">
      <p className="mb-3 text-sm text-slate-600">Sign out of every device and browser, including this one.</p>
      <Button variant="secondary" loading={out.pending} onClick={() => window.confirm('Sign out of all sessions?') && void out.run()}>
        Sign out all sessions
      </Button>
      {out.error && <div className="mt-3"><ErrorAlert message={out.error} /></div>}
    </Card>
  )
}

function Consents() {
  const consents = useApi<Consent[]>('/profile/consents')
  const save = useAction(async (consent_type: ConsentType, granted: boolean) => {
    await api.put('/profile/consents', { consent_type, granted })
    await consents.reload()
  })
  return (
    <Card title="Privacy and consent">
      {consents.loading && !consents.data && <Spinner />}
      {consents.error && <ErrorAlert message={consents.error} onRetry={consents.reload} />}
      {save.error && <div className="mb-3"><ErrorAlert message={save.error} /></div>}
      {consents.data && (
        <ul className="divide-y divide-slate-100">
          {consents.data.map((c) => {
            const info = CONSENT_INFO[c.consent_type] ?? { title: c.consent_type, text: '' }
            const id = `consent-${c.consent_type}`
            return (
              <li key={c.consent_type} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <label htmlFor={id} className="font-medium text-slate-900">{info.title}</label>
                  <p className="text-sm text-slate-600">{info.text}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.granted == null ? 'Not set yet' : `${c.granted ? 'Granted' : 'Withdrawn'} · updated ${formatDate(c.updated_at, true)}`}
                  </p>
                </div>
                <input
                  id={id}
                  type="checkbox"
                  role="switch"
                  className="mt-1 size-5 accent-indigo-600"
                  checked={c.granted === true}
                  disabled={save.pending}
                  onChange={(e) => void save.run(c.consent_type, e.target.checked)}
                />
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function DeleteAccount() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  const del = useAction(async () => {
    await api.delete('/profile', { params: { confirm: 'DELETE' } })
    await logout().catch(() => undefined)
    navigate('/', { replace: true })
  })
  return (
    <Card title="Delete account" className="border-rose-200">
      <p className="text-sm text-slate-700">
        Permanently deletes your account and personal data, including uploaded resumes. This cannot be undone. Accounts with recruitment
        decisions on record must be deactivated by an administrator instead.
      </p>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (typed === 'DELETE' && window.confirm('Permanently delete your account?')) void del.run()
        }}
      >
        <Field label='Type "DELETE" to confirm'>
          <input className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
        <Button type="submit" variant="danger" loading={del.pending} disabled={typed !== 'DELETE'}>Delete my account</Button>
      </form>
      {del.error && <div className="mt-3"><ErrorAlert message={del.error} /></div>}
    </Card>
  )
}

export default function SettingsPage() {
  const { user } = useAuth()
  return (
    <>
      <PageHeader title="Settings" subtitle={user ? `Signed in as ${user.email} (${user.role}).` : undefined} />
      <div className="space-y-6">
        <ChangePassword />
        <Sessions />
        <Consents />
        {user && user.role !== 'admin' && <DeleteAccount />}
      </div>
    </>
  )
}
