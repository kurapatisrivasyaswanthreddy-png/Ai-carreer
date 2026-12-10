import { createContext } from 'react'
import type { LoginPayload, RegisterPayload, User } from '../types/auth'

export interface AuthContextValue {
  user: User | null
  /** True while restoring a session from a stored token on first load. */
  initializing: boolean
  login: (payload: LoginPayload) => Promise<User>
  register: (payload: RegisterPayload) => Promise<User>
  /** Revokes the token on the server (best effort) and clears it locally. */
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
