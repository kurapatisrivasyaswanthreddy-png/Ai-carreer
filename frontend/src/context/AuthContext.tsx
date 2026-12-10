import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { tokenStore } from '../services/api'
import { authService } from '../services/auth'
import type { LoginPayload, RegisterPayload, User } from '../types/auth'
import { AuthContext } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [initializing, setInitializing] = useState(() => tokenStore.get() !== null)

  useEffect(() => {
    if (!tokenStore.get()) return
    let cancelled = false
    authService
      .me()
      .then((u) => !cancelled && setUser(u))
      .catch(() => tokenStore.clear())
      .finally(() => !cancelled && setInitializing(false))
    return () => {
      cancelled = true
    }
  }, [])

  // A 401 anywhere (expired or revoked token) signs the user out.
  useEffect(() => {
    const onExpired = () => setUser(null)
    window.addEventListener('aicip:session-expired', onExpired)
    return () => window.removeEventListener('aicip:session-expired', onExpired)
  }, [])

  const login = useCallback(async (payload: LoginPayload) => {
    const res = await authService.login(payload)
    tokenStore.set(res.access_token)
    setUser(res.user)
    return res.user
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await authService.register(payload)
    tokenStore.set(res.access_token)
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    try {
      if (tokenStore.get()) await authService.logout()
    } catch {
      // token may already be invalid; clear locally regardless
    }
    tokenStore.clear()
    setUser(null)
  }, [])

  const refreshUser = useCallback(async () => {
    setUser(await authService.me())
  }, [])

  const value = useMemo(() => ({ user, initializing, login, register, logout, refreshUser }), [user, initializing, login, register, logout, refreshUser])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
