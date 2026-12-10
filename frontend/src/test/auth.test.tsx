import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { AuthProvider } from '../context/AuthContext'
import { authService, fetchHealth } from '../services/auth'
import type { TokenResponse } from '../types/auth'

vi.mock('../services/auth', () => ({
  authService: { login: vi.fn(), register: vi.fn(), me: vi.fn() },
  fetchHealth: vi.fn(),
}))

const tokenResponse: TokenResponse = {
  access_token: 'tok',
  token_type: 'bearer',
  expires_in: 3600,
  user: { id: '1', email: 'asha@example.com', full_name: 'Asha Rao', role: 'candidate', is_active: true, created_at: '2026-01-01T00:00:00Z' },
}

function renderAt(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  )
}

beforeEach(() => {
  vi.mocked(fetchHealth).mockResolvedValue({ status: 'ok', database: 'ok' })
})

describe('landing page', () => {
  it('renders the tagline and live API status', async () => {
    renderAt('/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Understand your skills')
    expect(await screen.findByText('API and database online')).toBeInTheDocument()
  })
})

describe('login', () => {
  it('validates before calling the API', async () => {
    renderAt('/login')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument()
    expect(authService.login).not.toHaveBeenCalled()
  })

  it('logs in, stores the token and opens the dashboard', async () => {
    vi.mocked(authService.login).mockResolvedValue(tokenResponse)
    renderAt('/login')
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 's3curePass')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    // The dashboard is lazy-loaded; allow time for the chunk under a loaded machine.
    expect(await screen.findByText('Welcome, Asha Rao', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(localStorage.getItem('aicip.access_token')).toBe('tok')
  })
})

describe('register', () => {
  it('rejects mismatched passwords', async () => {
    renderAt('/register')
    await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao')
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 's3curePass')
    await userEvent.type(screen.getByLabelText('Confirm password'), 'different1')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument()
    expect(authService.register).not.toHaveBeenCalled()
  })

  it('submits the selected role without the confirmation field', async () => {
    vi.mocked(authService.register).mockResolvedValue({ ...tokenResponse, user: { ...tokenResponse.user, role: 'recruiter' } })
    renderAt('/register?role=recruiter')
    await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao')
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 's3curePass')
    await userEvent.type(screen.getByLabelText('Confirm password'), 's3curePass')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(authService.register).toHaveBeenCalledWith({
        full_name: 'Asha Rao',
        email: 'asha@example.com',
        password: 's3curePass',
        role: 'recruiter',
        consent_ai_processing: true,
      }),
    )
    expect(await screen.findByText('Recruiter workspace')).toBeInTheDocument()
  })
})

describe('protected routes', () => {
  it('redirects anonymous users to login', async () => {
    renderAt('/dashboard')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })
})
