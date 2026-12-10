import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router'
import { z } from 'zod'
import { AuthCard, FormError } from '../../components/AuthCard'
import { FormField } from '../../components/FormField'
import { getErrorMessage } from '../../services/api'
import { authService } from '../../services/auth'

// Same password rules as registration (backend/app/schemas/auth.py).
const schema = z
  .object({
    new_password: z
      .string()
      .min(8, 'Use at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    confirm_password: z.string(),
  })
  .refine((v) => v.new_password === v.confirm_password, { path: ['confirm_password'], message: 'Passwords do not match' })
type Form = z.infer<typeof schema>

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema) })

  const onSubmit = handleSubmit(async ({ new_password }) => {
    setError(null)
    try {
      setDone(await authService.confirmReset(token, new_password))
    } catch (err) {
      setError(getErrorMessage(err))
    }
  })

  const validToken = token.length >= 20
  return (
    <AuthCard title="Choose a new password" subtitle="Use at least 8 characters with a letter and a number.">
      {!validToken ? (
        <div className="space-y-4">
          <FormError message="This reset link is missing or incomplete. Request a new one." />
          <Link to="/forgot-password" className="block text-center text-sm font-medium text-indigo-600 hover:underline">Request a new link</Link>
        </div>
      ) : done ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{done}</p>
          <Link to="/login" className="block rounded-lg bg-indigo-600 px-4 py-2.5 text-center font-medium text-white hover:bg-indigo-700">Log in</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <FormError message={error} />
          <FormField label="New password" type="password" autoComplete="new-password" error={errors.new_password?.message} {...register('new_password')} />
          <FormField label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm_password?.message} {...register('confirm_password')} />
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Set new password
          </button>
          {error && <Link to="/forgot-password" className="block text-center text-sm text-indigo-600 hover:underline">Request a new link</Link>}
        </form>
      )}
    </AuthCard>
  )
}
