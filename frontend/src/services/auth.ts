import type { LoginPayload, RegisterPayload, TokenResponse, User } from '../types/auth'
import { api } from './api'

export const authService = {
  async login(payload: LoginPayload): Promise<TokenResponse> {
    const { data } = await api.post<TokenResponse>('/auth/login', payload)
    return data
  },
  async register(payload: RegisterPayload): Promise<TokenResponse> {
    const { data } = await api.post<TokenResponse>('/auth/register', payload)
    return data
  },
  async me(): Promise<User> {
    const { data } = await api.get<User>('/auth/me')
    return data
  },
  async logout(): Promise<void> {
    await api.post('/auth/logout')
  },
  async requestReset(email: string): Promise<string> {
    const { data } = await api.post<{ message: string }>('/auth/password-reset/request', { email })
    return data.message
  },
  async confirmReset(token: string, new_password: string): Promise<string> {
    const { data } = await api.post<{ message: string }>('/auth/password-reset/confirm', { token, new_password })
    return data.message
  },
}

export interface HealthStatus {
  status: 'ok' | 'degraded'
  database: 'ok' | 'unavailable'
}

export async function fetchHealth(): Promise<HealthStatus> {
  const { data } = await api.get<HealthStatus>('/health')
  return data
}
