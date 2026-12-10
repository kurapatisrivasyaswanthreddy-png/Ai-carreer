import { zodResolver } from '@hookform/resolvers/zod'
import { Briefcase, GraduationCap, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { AuthCard, FormError } from '../components/AuthCard'
import { FormField } from '../components/FormField'
import { useAuth } from '../hooks/useAuth'
import { getErrorMessage } from '../services/api'
import { registerSchema, type RegisterForm } from '../utils/validation'

const ROLE_OPTIONS = [
  { value: 'candidate', label: 'Job seeker', hint: 'Analyse my resume and find roles', icon: GraduationCap },
  { value: 'recruiter', label: 'Recruiter', hint: 'Post jobs and review candidates', icon: Briefcase },
] as const

export function RegisterPage() {
  const { register: registerUser } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [serverError, setServerError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: params.get('role') === 'recruiter' ? 'recruiter' : 'candidate', consent_ai_processing: true },
  })
  const selectedRole = useWatch({ control, name: 'role' })

  const onSubmit = handleSubmit(async ({ confirm_password: _confirm, ...values }) => {
    setServerError(null)
    try {
      await registerUser(values)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setServerError(getErrorMessage(err))
    }
  })

  return (
    <AuthCard
      title="Create your account"
      subtitle={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-indigo-600 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError message={serverError} />

        <fieldset>
          <legend className="text-sm font-medium text-slate-700">I am a</legend>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {ROLE_OPTIONS.map(({ value, label, hint, icon: Icon }) => (
              <label
                key={value}
                className={`cursor-pointer rounded-lg border p-3 text-sm transition ${
                  selectedRole === value ? 'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100' : 'border-slate-300 hover:bg-slate-50'
                }`}
              >
                <input type="radio" value={value} className="sr-only" {...register('role')} />
                <Icon className="size-5 text-indigo-600" aria-hidden />
                <span className="mt-2 block font-medium">{label}</span>
                <span className="block text-xs text-slate-500">{hint}</span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">HR and administrator accounts are created by a platform administrator.</p>
        </fieldset>

        <FormField label="Full name" autoComplete="name" error={errors.full_name?.message} {...register('full_name')} />
        <FormField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <FormField
          label="Password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <FormField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={errors.confirm_password?.message}
          {...register('confirm_password')}
        />

        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" {...register('consent_ai_processing')} />
          <span>
            I agree that my resume and profile are analysed by the platform's AI agents. You can withdraw this consent at any time in Settings; AI features are then disabled.
          </span>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Create account
        </button>
      </form>
    </AuthCard>
  )
}
