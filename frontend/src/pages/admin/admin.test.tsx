import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError, AxiosHeaders } from 'axios'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../services/api'
import BenchmarksPage from './BenchmarksPage'
import FeedbackPage from './FeedbackPage'
import JobModerationPage from './JobModerationPage'
import ModelRegistryPage from './ModelRegistryPage'
import TrainingDashboardPage from './TrainingDashboardPage'
import UserManagementPage from './UserManagementPage'
import WorkflowMonitoringPage from './WorkflowMonitoringPage'
import { metric, pct, qs, shortSha } from './format'

vi.mock('../../services/api', async (orig) => {
  const real = await orig<typeof import('../../services/api')>()
  return { ...real, api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() } }
})

const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const patch = vi.mocked(api.patch)

/** Route GET calls by URL prefix (longest match wins). */
function mockGet(routes: Record<string, unknown>) {
  get.mockImplementation(async (url: string) => {
    const key = Object.keys(routes).filter((k) => url.startsWith(k)).sort((a, b) => b.length - a.length)[0]
    if (key === undefined) throw new Error(`unmocked GET ${url}`)
    return { data: routes[key] }
  })
}

function httpError(status: number, detail: string) {
  const headers = new AxiosHeaders()
  return new AxiosError('fail', 'ERR', { headers }, null, { status, statusText: '', headers, config: { headers }, data: { detail } })
}

const renderPage = (el: ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('format helpers', () => {
  it('never invents values', () => {
    expect(pct(null)).toBe('—')
    expect(pct(0.875)).toBe('87.5%')
    expect(metric(undefined)).toBe('—')
    expect(metric(0.912345)).toBe('0.9123')
    expect(metric(12)).toBe('12')
    expect(shortSha(null)).toBe('—')
    expect(shortSha('abcdef0123456789')).toBe('abcdef012345')
    expect(qs({ a: '', b: null, c: 0, d: 'x' })).toBe('?c=0&d=x')
    expect(qs({})).toBe('')
  })
})

describe('UserManagementPage', () => {
  const users = {
    total: 1,
    items: [{ id: 'u1', email: 'r@x.io', full_name: 'Rita Recruiter', role: 'recruiter', is_active: true, created_at: '2026-01-01T00:00:00Z', last_login_at: null, company_id: null }],
  }
  const companies = [{ id: 'c1', name: 'Acme', is_verified: false, industry: null, location: null, created_at: '2026-01-01T00:00:00Z' }]

  it('lists users and companies, and deactivates after confirmation', async () => {
    mockGet({ '/admin/users': users, '/admin/companies': companies })
    patch.mockResolvedValue({ data: {} })
    renderPage(<UserManagementPage />)
    expect(await screen.findByText('Rita Recruiter')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Verify' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/admin/users/u1', { is_active: false }))
  })

  it('validates staff creation (12-char password, company for recruiters)', async () => {
    mockGet({ '/admin/users': users, '/admin/companies': companies })
    renderPage(<UserManagementPage />)
    await screen.findByText('Create staff account')
    await userEvent.type(screen.getByLabelText('Full name'), 'New Person')
    await userEvent.type(screen.getByLabelText('Email'), 'new@x.io')
    await userEvent.type(screen.getByLabelText(/Initial password/), 'short1')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Staff passwords need at least 12 characters')).toBeInTheDocument()
    expect(screen.getByText('HR and recruiter accounts must belong to a company')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('creates an admin without a company', async () => {
    mockGet({ '/admin/users': users, '/admin/companies': companies })
    post.mockResolvedValue({ data: {} })
    renderPage(<UserManagementPage />)
    await screen.findByText('Create staff account')
    await userEvent.type(screen.getByLabelText('Full name'), 'Ada Admin')
    await userEvent.type(screen.getByLabelText('Email'), 'ada@x.io')
    await userEvent.selectOptions(screen.getByLabelText('Role'), 'admin')
    await userEvent.type(screen.getByLabelText(/Initial password/), 'longpassword123')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/admin/users', { full_name: 'Ada Admin', email: 'ada@x.io', role: 'admin', password: 'longpassword123', company_id: null }),
    )
  })

  it('shows an error with retry when loading fails', async () => {
    get.mockRejectedValue(httpError(500, 'Database unavailable'))
    renderPage(<UserManagementPage />)
    expect((await screen.findAllByText('Database unavailable')).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Retry' }).length).toBeGreaterThan(0)
  })
})

describe('JobModerationPage', () => {
  it('shows fairness findings and sends a moderation action with reason', async () => {
    mockGet({
      '/admin/jobs': [{ id: 'j1', title: 'Rockstar Dev', company_name: 'Acme', location: null, is_remote: true, source: 'remotive', source_url: 'https://remotive.com/x', verification_status: 'unverified', status: 'open', published_at: null, fairness_findings: [{ category: 'age', match: 'young', context: 'a young team' }] }],
    })
    post.mockResolvedValue({ data: {} })
    renderPage(<JobModerationPage />)
    expect(await screen.findByText(/Fairness scan: 1 potential issue/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Original posting/ })).toHaveAttribute('href', 'https://remotive.com/x')
    await userEvent.type(screen.getByLabelText(/Reason/), 'biased wording')
    await userEvent.click(screen.getByRole('button', { name: 'Flag' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/admin/jobs/j1/moderate', { action: 'flag', reason: 'biased wording' }))
  })

  it('imports from Remotive and shows the report', async () => {
    mockGet({ '/admin/jobs': [] })
    post.mockResolvedValue({ data: { source: 'remotive', fetched: 5, created: 3, skipped_duplicates: 1, skipped_existing: 1, job_ids: [] } })
    renderPage(<JobModerationPage />)
    await screen.findByText('No jobs in this queue')
    await userEvent.type(screen.getByLabelText(/Search term/), 'python')
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/admin/jobs/import', { source: 'remotive', search: 'python', limit: 30 }))
    const report = await screen.findByRole('status')
    expect(within(report).getByText('Fetched')).toBeInTheDocument()
    expect(within(report).getByText('3')).toBeInTheDocument()
  })
})

describe('ModelRegistryPage', () => {
  const base = { model_name: 'resume_section_classifier', agent_id: 'agent_01', dataset_version_id: 'dv1', algorithm: 'logreg', params: null, artifact_path: null, artifact_sha256: null, test_macro_f1: 0.9, validation_macro_f1: 0.91, approval_status: 'approved', rollback_version: null, deployed_at: null, created_at: '2026-01-01T00:00:00Z' }

  it('disables Activate unless evaluation passed and surfaces 409 errors', async () => {
    mockGet({
      '/training/models': [
        { ...base, id: 'm2', version: 2, evaluation_passed: false, deployment_status: 'inactive' },
        { ...base, id: 'm1', version: 1, evaluation_passed: true, deployment_status: 'inactive' },
      ],
    })
    post.mockRejectedValue(httpError(409, 'Model already active'))
    renderPage(<ModelRegistryPage />)
    const buttons = await screen.findAllByRole('button', { name: 'Activate' })
    expect(buttons[0]).toBeDisabled()
    expect(buttons[1]).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Rollback' })).not.toBeInTheDocument()
    await userEvent.click(buttons[1])
    expect(await screen.findByText('Model already active')).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith('/training/models/m1/activate')
  })

  it('offers Rollback only for the active model', async () => {
    mockGet({ '/training/models': [{ ...base, id: 'm1', version: 1, evaluation_passed: true, deployment_status: 'active', rollback_version: null }] })
    renderPage(<ModelRegistryPage />)
    expect(await screen.findByRole('button', { name: 'Rollback' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activate' })).toBeDisabled()
  })
})

describe('TrainingDashboardPage', () => {
  it('lists all 11 statuses with API counts', async () => {
    mockGet({
      '/training/dashboard': { total_agents: 21, configured_agents: 21, knowledge_indexed_agents: 18, status_counts: { configured: 3, knowledge_indexed: 18 }, training_jobs: 0, training_jobs_by_status: {}, failed_training_jobs: 0, trained_models: 0, deployed_models: 0, model_versions: 0, dataset_versions: 0, evaluations_passed: 0, evaluations_failed: 0, knowledge_documents: 4, agents: [] },
      '/training/monitoring': { section_classifier_drift: { status: 'no_active_model', drift_detected: false } },
      '/training/jobs': [],
    })
    renderPage(<TrainingDashboardPage />)
    expect(await screen.findByText('Total agents')).toBeInTheDocument()
    expect(screen.getAllByText('21', { selector: 'p' })).toHaveLength(2)
    for (const s of ['not configured', 'configured', 'knowledge indexed', 'training pending', 'training running', 'training completed', 'evaluation pending', 'evaluation passed', 'evaluation failed', 'deployed', 'retraining required']) {
      expect(screen.getAllByText(s).length).toBeGreaterThan(0)
    }
    expect(screen.getByText(/never|Nothing is marked trained/)).toBeInTheDocument()
    expect(await screen.findByText('No training jobs yet')).toBeInTheDocument()
  })
})

describe('BenchmarksPage', () => {
  it('shows metrics against thresholds from the API and runs a single suite', async () => {
    mockGet({
      '/training/evaluations': {
        model_evaluations: [],
        benchmarks: [
          { id: 'b2', agent_id: 'agent_13_bias_fairness', suite: 'fairness', suite_version: 1, passed: true, case_count: 20, metrics: { detection_rate: 0.95 }, thresholds: { detection_rate: 0.9 }, details: { note: 'seeded cases' }, created_at: '2026-01-02T00:00:00Z' },
          { id: 'b1', agent_id: 'agent_13_bias_fairness', suite: 'fairness', suite_version: 1, passed: false, case_count: 20, metrics: { detection_rate: 0.5 }, thresholds: { detection_rate: 0.9 }, details: null, created_at: '2026-01-01T00:00:00Z' },
        ],
      },
      '/agents': [{ id: 'agent_13_bias_fairness', number: 13, name: 'Bias and Fairness Agent', stage: 'validation' }],
    })
    post.mockResolvedValue({ data: [{ agent_id: 'agent_13_bias_fairness', passed: true }] })
    renderPage(<BenchmarksPage />)
    expect(await screen.findByText('0.9500')).toBeInTheDocument()
    expect(screen.getByText('≥ 0.9000')).toBeInTheDocument()
    expect(screen.getByText('History (1 earlier runs)')).toBeInTheDocument()
    expect(screen.getByText('Note: seeded cases')).toBeInTheDocument()
    await screen.findByRole('option', { name: /Bias and Fairness Agent/ })
    await userEvent.selectOptions(screen.getByLabelText('Agent'), 'agent_13_bias_fairness')
    await userEvent.click(screen.getByRole('button', { name: 'Run suite' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/training/benchmarks/run?agent_id=agent_13_bias_fairness'))
    expect(await screen.findByText(/Ran 1 suite\(s\): 1 passed, 0 failed/)).toBeInTheDocument()
  })
})

describe('FeedbackPage', () => {
  it('defaults to unreviewed and sends accept with training flag', async () => {
    mockGet({ '/training/feedback': [{ id: 'f1', agent_id: 'agent_01', task_id: null, submitter_role: 'candidate', category: 'wrong_skill', comment: 'Missed Python', original_output: {}, corrected_output: null, review_status: 'unreviewed', use_for_training: false, created_at: '2026-01-01T00:00:00Z' }] })
    post.mockResolvedValue({ data: {} })
    renderPage(<FeedbackPage />)
    expect(await screen.findByText('Missed Python')).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith(expect.stringContaining('review_status=unreviewed'))
    await userEvent.click(screen.getByLabelText(/Use for training/))
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/training/feedback/f1/review', { review_status: 'accepted', use_for_training: true }))
  })
})

describe('WorkflowMonitoringPage', () => {
  it('rejects invalid params JSON and runs a valid workflow', async () => {
    mockGet({
      '/agents/workflows/types': [{ workflow_type: 'resume_analysis', stages: [['agent_01_resume_intelligence']] }],
      '/agents/workflows/w1': { id: 'w1', workflow_type: 'resume_analysis', status: 'completed', routed_agents: ['agent_01_resume_intelligence'], correction_rounds: 0, created_at: '2026-01-01T00:00:00Z', started_at: null, finished_at: null, report: { sections: { agent_01_resume_intelligence: { output_data: {} } }, failed_or_rejected: {}, validation_summary: { findings: [], correction_rounds: 0 } }, messages: [], validations: [] },
      '/agents/workflows': [],
    })
    post.mockResolvedValue({ data: { id: 'w1' } })
    renderPage(<WorkflowMonitoringPage />)
    const params = await screen.findByLabelText(/Parameters/)
    await userEvent.clear(params)
    await userEvent.type(params, 'not json')
    await userEvent.click(screen.getByRole('button', { name: 'Run workflow' }))
    expect(await screen.findByText('Parameters must be valid JSON.')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
    await userEvent.clear(params)
    await userEvent.type(params, '{{"resume_id": "r1"}')
    await userEvent.click(screen.getByRole('button', { name: 'Run workflow' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/agents/workflows/run', { workflow_type: 'resume_analysis', params: { resume_id: 'r1' } }))
    expect(await screen.findByText('Report sections (1)')).toBeInTheDocument()
  })
})
