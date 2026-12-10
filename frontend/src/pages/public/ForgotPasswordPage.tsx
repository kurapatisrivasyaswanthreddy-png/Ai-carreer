import { zodResolver } from '@hookform/resolvers/zod'
import { AxiosError } from 'axios'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { z } from 'zod'
import { AuthCard, FormError } from '../../components/AuthCard'
import { FormField } from '../../components/FormField'
import { getErrorMessage } from '../../services/api'
import { authService } from '../../services/auth'

const schema = z.object({ email: z.email('Enter a valid email address') })
type Form = z.infer<typeof schema>

/** Shown whatever the outcome, so the page never reveals whether an account exists. */
const NEUTRAL = 'If an account exists for that email, a reset link has been sent.'

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) })

  const onSubmit = handleSubmit(async ({ email }) => {
    setError(null)
    try {
      await authService.requestReset(email)
      setSent(true)
    } catch (err) {
      // Only surface errors that say nothing about the account: server unreachable or rate limited.
      if (err instanceof AxiosError && (!err.response || err.response.status === 429)) setError(getErrorMessage(err, 'Too many requests. Try again later.'))
      else setSent(true)
    }
  })

  return (
    <AuthCard
      title="Reset your password"
      subtitle={<>Remembered it? <Link to="/login" className="font-medium text-indigo-600 hover:underline">Log in</Link></>}
    >
      {sent ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{NEUTRAL}</p>
          <p className="text-sm text-slate-600">If it does not arrive within a few minutes, check your spam folder or request another link.</p>
          <Link to="/login" className="block text-center text-sm font-medium text-indigo-600 hover:underline">Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <FormError message={error} />
          <p className="text-sm text-slate-600">Enter the email address you signed up with and we will send you a reset link.</p>
          <FormField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Send reset link
          </button>
        </form>
      )}
    </AuthCard>
  )
}
