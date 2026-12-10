import { Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../hooks/useAuth'
import type { UserRole } from '../types/auth'

interface Props {
  children: ReactNode
  /** If given, only these roles may view the route. */
  roles?: UserRole[]
}

const HOME: Record<UserRole, string> = { candidate: '/candidate', recruiter: '/recruiter', hr: '/hr', admin: '/admin' }

export function ProtectedRoute({ children, roles }: Props) {
  const { user, initializing } = useAuth()
  const location = useLocation()

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        <Loader2 className="size-6 animate-spin" aria-label="Loading" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME[user.role]} replace />
  return <>{children}</>
}
