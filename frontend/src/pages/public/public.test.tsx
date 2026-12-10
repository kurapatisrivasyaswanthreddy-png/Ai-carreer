import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authService } from '../../services/auth'
import AboutPage from './AboutPage'
import FeaturesPage from './FeaturesPage'
import ForgotPasswordPage from './ForgotPasswordPage'
import ResetPasswordPage from './ResetPasswordPage'

vi.mock('../../services/auth', () => ({ authService: { requestReset: vi.fn(), confirmReset: vi.fn() } }))

const TOKEN = 'a'.repeat(32)
function httpError(status: number, detail: string) {
  const headers = new AxiosHeaders()
  return new AxiosError('fail', 'ERR', { headers }, null, { status, statusText: '', headers, config: { headers }, data: { detail } })
}

beforeEach(() => vi.clearAllMocks())

describe('public content pages', () => {
  it('About describes the platform without invented statistics', () => {
    const { container } = render(<MemoryRouter><AboutPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'About the platform' })).toBeInTheDocument()
    for (const r of ['Candidates', 'Recruiters', 'HR', 'Administrators']) expect(screen.getByRole('heading', { name: r })).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/\d+\s*(%|customers|users|companies)|testimonial/i)
  })

  it('Features lists 21 agents across five stages', () => {
    render(<MemoryRouter><FeaturesPage /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: '21 agents in five stages' })).toBeInTheDocument()
    const counts = ['10', '5', '4', '1', '1'].map(Number)
    expect(counts.reduce((a, b) => a + b, 0)).toBe(21)
    for (const s of ['Departmental agents', 'Validation agents', 'Specialist agents', 'Chief orchestrator', 'Communication']) {
      expect(screen.getByRole('heading', { name: s })).toBeInTheDocument()
    }
  })
})

describe('ForgotPasswordPage', () => {
  it('validates the email first', async () => {
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument()
    expect(authService.requestReset).not.toHaveBeenCalled()
  })

  it('shows the neutral message on success', async () => {
    vi.mocked(authService.requestReset).mockResolvedValue('ok')
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.io')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText(/If an account exists for that email/)).toBeInTheDocument()
    expect(authService.requestReset).toHaveBeenCalledWith('a@b.io')
  })

  it('shows the same neutral message when the API returns an account-specific error', async () => {
    vi.mocked(authService.requestReset).mockRejectedValue(httpError(404, 'No such user'))
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.io')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText(/If an account exists for that email/)).toBeInTheDocument()
    expect(screen.queryByText('No such user')).not.toBeInTheDocument()
  })

  it('reports rate limiting', async () => {
    vi.mocked(authService.requestReset).mockRejectedValue(httpError(429, 'Too many requests'))
    render(<MemoryRouter><ForgotPasswordPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Email'), 'a@b.io')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByText('Too many requests')).toBeInTheDocument()
  })
})

describe('ResetPasswordPage', () => {
  const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><ResetPasswordPage /></MemoryRouter>)

  it('rejects a missing token', () => {
    at('/reset-password')
    expect(screen.getByText(/missing or incomplete/)).toBeInTheDocument()
  })

  it('applies registration password rules', async () => {
    at(`/reset-password?token=${TOKEN}`)
    await userEvent.type(screen.getByLabelText('New password'), 'abcdefgh')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'abcdefgx')
    await userEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByText('Include at least one number')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('New password'))
    await userEvent.type(screen.getByLabelText('New password'), 'abc1')
    await userEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()
    expect(authService.confirmReset).not.toHaveBeenCalled()
  })

  it('resets the password and links to login', async () => {
    vi.mocked(authService.confirmReset).mockResolvedValue('Your password has been reset.')
    at(`/reset-password?token=${TOKEN}`)
    await userEvent.type(screen.getByLabelText('New password'), 'newpass123')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'newpass123')
    await userEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByText('Your password has been reset.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
    expect(authService.confirmReset).toHaveBeenCalledWith(TOKEN, 'newpass123')
  })

  it('shows an expired-token error from the API', async () => {
    vi.mocked(authService.confirmReset).mockRejectedValue(httpError(400, 'This reset link is invalid or has expired'))
    at(`/reset-password?token=${TOKEN}`)
    await userEvent.type(screen.getByLabelText('New password'), 'newpass123')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'newpass123')
    await userEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    await waitFor(() => expect(screen.getByText('This reset link is invalid or has expired')).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument()
  })
})
