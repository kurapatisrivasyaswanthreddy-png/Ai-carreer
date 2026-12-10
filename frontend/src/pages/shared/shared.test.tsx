import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthContextValue } from '../../context/auth-context'
import { useAuth } from '../../hooks/useAuth'
import { api } from '../../services/api'
import type { User } from '../../types/auth'
import NotificationsPage from './NotificationsPage'
import SettingsPage from './SettingsPage'

vi.mock('../../services/api', async (orig) => {
  const real = await orig<typeof import('../../services/api')>()
  return { ...real, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})
vi.mock('../../hooks/useAuth', () => ({ useAuth: vi.fn() }))

const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const put = vi.mocked(api.put)
const del = vi.mocked(api.delete)

const baseUser: User = { id: 'u1', email: 'c@x.io', full_name: 'Cara', role: 'candidate', is_active: true, created_at: '2026-01-01T00:00:00Z' }
const auth = { logout: vi.fn(async () => undefined), refreshUser: vi.fn(async () => undefined) }
function asUser(role: User['role']) {
  vi.mocked(useAuth).mockReturnValue({ ...auth, user: { ...baseUser, role }, initializing: false, login: vi.fn(), register: vi.fn() } as unknown as AuthContextValue)
}

const consents = [
  { consent_type: 'ai_processing', granted: true, updated_at: '2026-01-01T00:00:00Z' },
  { consent_type: 'profile_visible_to_recruiters', granted: null, updated_at: null },
  { consent_type: 'training_data_use', granted: false, updated_at: '2026-01-01T00:00:00Z' },
  { consent_type: 'email_communication', granted: true, updated_at: '2026-01-01T00:00:00Z' },
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  get.mockImplementation(async () => ({ data: consents }))
})

describe('SettingsPage', () => {
  it('changes the password, stores the new token and refreshes the user', async () => {
    asUser('candidate')
    post.mockResolvedValue({ data: { access_token: 'new-token', token_type: 'bearer', expires_in: 1, user: baseUser } })
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Current password'), 'oldpass123')
    await userEvent.type(screen.getByLabelText('New password'), 'newpass123')
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'newpass123')
    await userEvent.click(screen.getByRole('button', { name: 'Update password' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/change-password', { current_password: 'oldpass123', new_password: 'newpass123' }))
    expect(localStorage.getItem('aicip.access_token')).toBe('new-token')
    expect(auth.refreshUser).toHaveBeenCalled()
    expect(await screen.findByText(/Password updated/)).toBeInTheDocument()
  })

  it('validates the new password', async () => {
    asUser('candidate')
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Current password'), 'x')
    await userEvent.type(screen.getByLabelText('New password'), 'onlyletters')
    await userEvent.click(screen.getByRole('button', { name: 'Update password' }))
    expect(await screen.findByText('Include at least one number')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('signs out all sessions', async () => {
    asUser('candidate')
    post.mockResolvedValue({ data: { message: 'ok' } })
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Sign out all sessions' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/logout-all'))
    expect(auth.logout).toHaveBeenCalled()
  })

  it('shows all four consents and updates one', async () => {
    asUser('candidate')
    put.mockResolvedValue({ data: {} })
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    const training = await screen.findByLabelText('Use my data to improve models')
    expect(screen.getByLabelText('AI processing')).toBeChecked()
    expect(screen.getByLabelText('Profile visible to recruiters')).not.toBeChecked()
    expect(screen.getByLabelText('Email communication')).toBeChecked()
    expect(screen.getByText('Not set yet')).toBeInTheDocument()
    await userEvent.click(training)
    await waitFor(() => expect(put).toHaveBeenCalledWith('/profile/consents', { consent_type: 'training_data_use', granted: true }))
  })

  it('requires typing DELETE before deleting the account', async () => {
    asUser('candidate')
    del.mockResolvedValue({ data: { message: 'deleted' } })
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    const btn = screen.getByRole('button', { name: 'Delete my account' })
    expect(btn).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/Type "DELETE"/), 'delete')
    expect(btn).toBeDisabled()
    await userEvent.clear(screen.getByLabelText(/Type "DELETE"/))
    await userEvent.type(screen.getByLabelText(/Type "DELETE"/), 'DELETE')
    await userEvent.click(btn)
    await waitFor(() => expect(del).toHaveBeenCalledWith('/profile', { params: { confirm: 'DELETE' } }))
  })

  it('hides account deletion for admins', () => {
    asUser('admin')
    render(<MemoryRouter><SettingsPage /></MemoryRouter>)
    expect(screen.queryByRole('button', { name: 'Delete my account' })).not.toBeInTheDocument()
  })
})

describe('NotificationsPage', () => {
  const data = {
    unread: 1,
    items: [
      { id: 'n1', kind: 'offer', title: 'You have an offer', body: 'Open it', link: '/candidate/offers/o1', is_read: false, created_at: '2026-01-01T00:00:00Z' },
      { id: 'n2', kind: 'info', title: 'Welcome', body: null, link: null, is_read: true, created_at: '2026-01-01T00:00:00Z' },
    ],
  }

  it('lists notifications with links, filters unread and marks all read', async () => {
    asUser('candidate')
    get.mockImplementation(async () => ({ data }))
    post.mockResolvedValue({ data: { message: 'ok' } })
    render(<MemoryRouter><NotificationsPage /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: /You have an offer/ })).toHaveAttribute('href', '/candidate/offers/o1')
    expect(screen.getByText('1 unread')).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Unread only'))
    await waitFor(() => expect(get).toHaveBeenLastCalledWith(expect.stringContaining('unread_only=true')))
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/notifications/read-all'))
  })

  it('shows the empty state', async () => {
    asUser('candidate')
    get.mockImplementation(async () => ({ data: { unread: 0, items: [] } }))
    render(<MemoryRouter><NotificationsPage /></MemoryRouter>)
    expect(await screen.findByText('No notifications yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled()
  })
})
