export type UserRole = 'candidate' | 'recruiter' | 'hr' | 'admin'

/** Roles a user may pick at sign-up. HR and admin accounts are provisioned by an administrator. */
export type SelfRegisterRole = Extract<UserRole, 'candidate' | 'recruiter'>

export interface User {
  id: string
  email: string
  full_name: string
  role: UserRole
  is_active: boolean
  created_at: string
}

export interface TokenResponse {
  access_token: string
  token_type: 'bearer'
  expires_in: number
  user: User
}

export interface LoginPayload {
  email: string
  password: string
}

export interface RegisterPayload extends LoginPayload {
  full_name: string
  role: SelfRegisterRole
  consent_ai_processing?: boolean
}
