/** Behaviour tests for the recruiter and HR pages with the API mocked at the axios-instance level. */
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  role: 'recruiter' as 'recruiter' | 'hr',
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
}))

vi.mock('../../services/api', () => ({
  api: h.api,
  getErrorMessage: (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.'),
  openProtectedFile: vi.fn(),
}))
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 's@x.io', full_name: 'Sam Staff', role: h.role, is_active: true, created_at: '2026-01-01T00:00:00Z' } }),
}))

import HRDashboard from '../hr/HRDashboard'
import OfferAuthorizationPage from '../hr/OfferAuthorizationPage'
import OfferGenerationPage from '../hr/OfferGenerationPage'
import RecruitmentAnalyticsPage from '../hr/RecruitmentAnalyticsPage'
import SelectionApprovalPage from '../hr/SelectionApprovalPage'
import ApplicantsPage from './ApplicantsPage'
import CandidateDetailsPage from './CandidateDetailsPage'
import JobManagementPage from './JobManagementPage'
import RecruiterDashboard from './RecruiterDashboard'

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

type Routes = Record<string, unknown>
/** Resolve GETs by URL prefix (longest match wins); unknown URLs reject so missing mocks are visible. */
function mockGets(routes: Routes) {
  h.api.get.mockImplementation((url: string) => {
    const key = Object.keys(routes).filter((k) => url === k || url.startsWith(k)).sort((a, b) => b.length - a.length)[0]
    if (key === undefined) return Promise.reject(new Error(`unmocked GET ${url}`))
    const v = routes[key]
    return v instanceof Error ? Promise.reject(v) : Promise.resolve({ data: typeof v === 'function' ? (v as (u: string) => unknown)(url) : v })
  })
}

function renderAt(path: string, pattern: string, element: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={element} />
        <Route path="*" element={<p>navigated</p>} />
        <Route path="/hr/offers/:offerId" element={<p>offer detail page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const pipeline = { saved: 0, applied: 3, under_review: 1, shortlisted: 2, interview: 1, offered: 1, rejected: 1, offer_accepted: 0, offer_declined: 0, withdrawn: 0 }
const app = (over: Record<string, unknown> = {}) => ({
  id: 'a1', job_id: 'j1', candidate_id: 'c1', status: 'applied', applied_at: '2026-02-01T10:00:00Z', created_at: '2026-02-01T10:00:00Z',
  last_activity_at: '2026-02-02T10:00:00Z', follow_up_at: null, cover_letter: null, resume_version_id: 'rv1',
  job: { title: 'Backend Engineer', company_name: 'Acme', location: 'Pune', status: 'open' }, candidate_name: 'Priya N', recruiter_notes: null, ...over,
})

beforeEach(() => {
  h.role = 'recruiter'
  Object.values(h.api).forEach((f) => f.mockReset())
})

describe('RecruiterDashboard', () => {
  it('prompts for company setup when the company is missing', async () => {
    mockGets({ '/dashboard/analytics': { role: 'recruiter', company: null } })
    renderAt('/recruiter', '/recruiter', <RecruiterDashboard />)
    expect(await screen.findByText('Set up your company first')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /create or update the company profile/i })).toHaveAttribute('href', '/recruiter/company')
  })

  it('shows live stats from the analytics endpoint', async () => {
    mockGets({ '/dashboard/analytics': { role: 'recruiter', pipeline, jobs: { open: 2, closed: 1 }, applications_last_30_days: 7, applications_per_job: [{ title: 'Backend Engineer', count: 4 }], offers: { sent: 1, accepted: 2 } } })
    renderAt('/recruiter', '/recruiter', <RecruiterDashboard />)
    expect(await screen.findByText('Open jobs')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('3 jobs in total')).toBeInTheDocument()
    expect(screen.getByText('2 accepted')).toBeInTheDocument()
  })

  it('shows the error with a retry that refetches', async () => {
    mockGets({ '/dashboard/analytics': new Error('Cannot reach the server.') })
    renderAt('/recruiter', '/recruiter', <RecruiterDashboard />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server.')
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(h.api.get).toHaveBeenCalledTimes(2)
  })
})

describe('ApplicantsPage', () => {
  const routes = { '/recruiter/jobs': [{ id: 'j1', title: 'Backend Engineer', applicant_count: 3 }], '/recruiter/applications': { items: [app()], pipeline } }

  it('links rows to the recruiter details route for recruiters', async () => {
    mockGets(routes)
    renderAt('/recruiter/applicants', '/recruiter/applicants', <ApplicantsPage />)
    expect(await screen.findByRole('link', { name: /view details/i })).toHaveAttribute('href', '/recruiter/applications/a1')
  })

  it('links rows to /hr/candidates for HR users', async () => {
    h.role = 'hr'
    mockGets(routes)
    renderAt('/hr/candidates', '/hr/candidates', <ApplicantsPage />)
    expect(await screen.findByRole('link', { name: /view details/i })).toHaveAttribute('href', '/hr/candidates/a1')
  })

  it('passes job and status filters to the API', async () => {
    mockGets(routes)
    renderAt('/recruiter/applicants', '/recruiter/applicants', <ApplicantsPage />)
    await screen.findByText('Priya N')
    await userEvent.selectOptions(screen.getByLabelText(/^status/i), 'shortlisted')
    await waitFor(() => expect(h.api.get).toHaveBeenCalledWith('/recruiter/applications?limit=100&status_filter=shortlisted'))
    await userEvent.selectOptions(screen.getByLabelText(/^job/i), 'j1')
    await waitFor(() => expect(h.api.get).toHaveBeenCalledWith('/recruiter/applications?limit=100&job_id=j1&status_filter=shortlisted'))
  })

  it('points to company setup when the backend says the company is missing', async () => {
    mockGets({ '/recruiter/jobs': new Error('Set up your company profile first'), '/recruiter/applications': new Error('Set up your company profile first') })
    renderAt('/recruiter/applicants', '/recruiter/applicants', <ApplicantsPage />)
    expect((await screen.findAllByRole('link', { name: /set up your company profile/i }))[0]).toHaveAttribute('href', '/recruiter/company')
  })
})

describe('CandidateDetailsPage', () => {
  const details = (status: string) => ({
    '/recruiter/applications/a1/candidate': {
      application: { ...app({ status }), recruiter_notes: 'Strong API work' },
      candidate: { id: 'c1', full_name: 'Priya N' },
      resume: { version_id: 'rv1', quality_score: 82, parsed: { summary: 'Backend dev', skills: [{ name: 'Python', category: 'lang', evidence: 'Built APIs', confidence: 1, sections: ['skills'] }], experience_months: 30 } },
      interviews: [],
    },
    '/applications/a1': { ...app({ status }), history: [{ from: null, to: 'applied', at: '2026-02-01T10:00:00Z', note: null }] },
    '/recruiter/jobs/j1/candidates': {
      result: {
        job_id: 'j1', job_title: 'Backend Engineer', notes: ['Ordering by compatibility is decision support only. No candidate has been rejected or selected by the AI.'],
        candidates: [
          { application_id: 'a2', candidate_name: 'Other Person', status: 'applied', summary: ['x'], match: null, evidence: [] },
          { application_id: 'a1', candidate_name: 'Priya N', status, summary: ['Holds 3 of the listed skills: Python.'], match: { final_score: 71.5, semantic_similarity: 0.7, skill_coverage: 0.8, experience_relevance: 0.6 }, evidence: [{ skill: 'Python', resume_excerpt: 'Built APIs' }] },
        ],
      },
      warnings: [], evidence: [], confidence: 0.8, validation: [], workflow: { id: 'wf123456789', workflow_type: 'candidate_review', status: 'completed', routed_agents: [], correction_rounds: 0, created_at: '', started_at: null, finished_at: null },
    },
  })

  it('offers only the allowed staff transitions for "applied"', async () => {
    mockGets(details('applied'))
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    expect(await screen.findByRole('button', { name: 'Shortlist' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark under review' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Move to interview' })).not.toBeInTheDocument()
    expect(screen.getByText(/interviews can be scheduled once/i)).toBeInTheDocument()
  })

  it('shows no actions for terminal or offer statuses', async () => {
    mockGets(details('offered'))
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    expect(await screen.findByText(/no further status changes/i)).toBeInTheDocument()
  })

  it('requires a reason and confirmation before rejecting', async () => {
    mockGets(details('applied'))
    h.api.patch.mockResolvedValue({ data: {} })
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }))
    const dialog = screen.getByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'Reject application' })
    expect(confirm).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText(/reason for rejection/i), 'Missing required backend skills')
    expect(confirm).toBeEnabled()
    await userEvent.click(confirm)
    await waitFor(() => expect(h.api.patch).toHaveBeenCalledWith('/applications/a1', { status: 'rejected', note: 'Missing required backend skills' }))
  })

  it('saves recruiter notes via PATCH', async () => {
    mockGets(details('applied'))
    h.api.patch.mockResolvedValue({ data: {} })
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    const box = await screen.findByLabelText('Recruiter notes')
    expect(box).toHaveValue('Strong API work')
    await userEvent.type(box, ' and tests')
    await userEvent.click(screen.getByRole('button', { name: 'Save notes' }))
    await waitFor(() => expect(h.api.patch).toHaveBeenCalledWith('/applications/a1', { recruiter_notes: 'Strong API work and tests' }))
  })

  it('schedules interviews with a timezone-aware ISO timestamp', async () => {
    mockGets(details('shortlisted'))
    h.api.post.mockResolvedValue({ data: {} })
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    await userEvent.type(await screen.findByLabelText('Round name'), 'Technical 1')
    const future = new Date(Date.now() + 3 * 86400000)
    const local = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}T10:30`
    await userEvent.type(screen.getByLabelText(/starts at/i), local)
    await userEvent.click(screen.getByRole('button', { name: 'Schedule interview' }))
    await waitFor(() => expect(h.api.post).toHaveBeenCalled())
    const [url, body] = h.api.post.mock.calls[0]
    expect(url).toBe('/recruiter/interviews')
    expect(body).toMatchObject({ application_id: 'a1', round_name: 'Technical 1', duration_minutes: 45, starts_at: new Date(local).toISOString() })
    expect(body.starts_at).toMatch(/Z$/)
  })

  it('rejects interview times in the past without calling the API', async () => {
    mockGets(details('shortlisted'))
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    await userEvent.type(await screen.findByLabelText('Round name'), 'Technical 1')
    await userEvent.type(screen.getByLabelText(/starts at/i), '2020-01-01T10:00')
    await userEvent.click(screen.getByRole('button', { name: 'Schedule interview' }))
    expect(await screen.findByText('The interview must be scheduled in the future.')).toBeInTheDocument()
    expect(h.api.post).not.toHaveBeenCalled()
  })

  it('AI review shows only this applicant with the no-decision note', async () => {
    mockGets(details('applied'))
    renderAt('/recruiter/applications/a1', '/recruiter/applications/:applicationId', <CandidateDetailsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Run review' }))
    expect(await screen.findByText(/no candidate has been rejected or selected by the ai/i)).toBeInTheDocument()
    expect(screen.getByText('Compatibility 71.5 / 100')).toBeInTheDocument()
    expect(screen.getByText('Holds 3 of the listed skills: Python.')).toBeInTheDocument()
    expect(screen.queryByText('Other Person')).not.toBeInTheDocument()
  })

  it('shows the Selection approval link to HR users only', async () => {
    h.role = 'hr'
    mockGets(details('interview'))
    renderAt('/hr/candidates/a1', '/hr/candidates/:applicationId', <CandidateDetailsPage />)
    expect(await screen.findByRole('link', { name: 'Selection approval' })).toHaveAttribute('href', '/hr/selections')
  })
})

describe('JobManagementPage', () => {
  it('blocks critical skills that are not required, then shows create findings', async () => {
    mockGets({ '/recruiter/jobs': [] })
    h.api.post.mockResolvedValue({
      data: { id: 'j9', title: 'Backend Engineer', status: 'open', verification_status: 'flagged', duplicate_of: 'j1', unrecognised_skills: ['Zorblang'],
        fairness_findings: [{ category: 'age', match: 'young', context: 'a young team' }] },
    })
    renderAt('/recruiter/jobs', '/recruiter/jobs', <JobManagementPage />)
    await screen.findByText('No jobs yet')
    await userEvent.click(screen.getByRole('button', { name: /new job/i }))
    await userEvent.type(screen.getByLabelText('Job title'), 'Backend Engineer')
    await userEvent.type(screen.getByLabelText(/^description/i), 'Build and run Python APIs for our payments platform.')
    await userEvent.type(screen.getByLabelText('Critical skills'), 'Python{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Create job' }))
    expect(await screen.findByText(/critical skills should also be listed as required: python/i)).toBeInTheDocument()
    expect(h.api.post).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('Required skills'), 'Python{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Create job' }))
    await waitFor(() => expect(h.api.post).toHaveBeenCalled())
    expect(h.api.post.mock.calls[0][1]).toMatchObject({ required_skills: ['Python'], critical_skills: ['Python'], salary_currency: null, status: 'open' })
    expect(await screen.findByText(/flagged for potentially discriminatory wording/i)).toBeInTheDocument()
    expect(screen.getByText(/same content already exists/i)).toBeInTheDocument()
    expect(screen.getByText(/Zorblang/)).toBeInTheDocument()
  })

  it('requires a currency when a salary is entered', async () => {
    mockGets({ '/recruiter/jobs': [] })
    renderAt('/recruiter/jobs', '/recruiter/jobs', <JobManagementPage />)
    await userEvent.click(await screen.findByRole('button', { name: /new job/i }))
    await userEvent.type(screen.getByLabelText('Job title'), 'Backend Engineer')
    await userEvent.type(screen.getByLabelText(/^description/i), 'Build and run Python APIs for our payments platform.')
    await userEvent.type(screen.getByLabelText('Salary minimum'), '1000')
    await userEvent.click(screen.getByRole('button', { name: 'Create job' }))
    expect(await screen.findByText(/3-letter currency code/i)).toBeInTheDocument()
    expect(h.api.post).not.toHaveBeenCalled()
  })
})

describe('SelectionApprovalPage', () => {
  const routes = {
    '/hr/selections/pending': [{ application_id: 'a1', candidate_name: 'Priya N', job_title: 'Backend Engineer', status: 'interview', interviews: [{ round: 'Tech', status: 'completed', rating: 4, recommendation: 'yes' }] }],
    '/hr/selections': [{ id: 's1', application_id: 'a5', candidate_name: 'Old Hire', job_title: 'QA', decision: 'approved', justification: 'Great fit overall', created_at: '2026-01-05T00:00:00Z', has_offer: false }],
  }

  it('states the human-decision rule and links approved selections to offer generation', async () => {
    h.role = 'hr'
    mockGets(routes)
    renderAt('/hr/selections', '/hr/selections', <SelectionApprovalPage />)
    expect(await screen.findByText('This is the official human hiring decision. AI scores cannot make or trigger it.')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Generate offer' })).toHaveAttribute('href', '/hr/offers/new?application_id=a5')
    expect(screen.getByText('4/5')).toBeInTheDocument()
  })

  it('needs evidence and a 10+ character justification, then posts the decision', async () => {
    h.role = 'hr'
    mockGets(routes)
    h.api.post.mockResolvedValue({ data: {} })
    renderAt('/hr/selections', '/hr/selections', <SelectionApprovalPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Decide' }))
    const submit = screen.getByRole('button', { name: 'Approve selection…' })
    expect(submit).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/justification/i), 'too short')
    await userEvent.click(screen.getByLabelText(/resume and parsed profile/i))
    expect(submit).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/justification/i), ' but now long enough')
    await userEvent.click(screen.getByLabelText(/interview ratings/i))
    expect(submit).toBeEnabled()
    await userEvent.click(submit)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Record approval' }))
    await waitFor(() =>
      expect(h.api.post).toHaveBeenCalledWith('/hr/selections/a1/approve', {
        decision: 'approved',
        justification: 'too short but now long enough',
        evidence_reviewed: { resume: true, interviews: true, ai_summary: false, recruiter_notes: false },
      }),
    )
  })
})

describe('OfferGenerationPage', () => {
  const routes = {
    '/hr/selections': [
      { id: 's1', application_id: 'a1', candidate_name: 'Priya N', job_title: 'Backend Engineer', decision: 'approved', justification: 'x', created_at: '2026-01-05T00:00:00Z', has_offer: false },
      { id: 's2', application_id: 'a2', candidate_name: 'Has Offer', job_title: 'QA', decision: 'approved', justification: 'x', created_at: '2026-01-05T00:00:00Z', has_offer: true },
      { id: 's3', application_id: 'a3', candidate_name: 'Rejected One', job_title: 'QA', decision: 'rejected', justification: 'x', created_at: '2026-01-05T00:00:00Z', has_offer: false },
    ],
    '/hr/templates/default-body': { body: 'Dear {candidate_name}, ...', placeholders: ['candidate_name', 'salary'] },
    '/hr/templates': [
      { id: 't1', name: 'Standard', version: 2, body: 'b', employment_conditions: 'c', is_approved: true, created_at: '2026-01-01T00:00:00Z' },
      { id: 't2', name: 'Draft tpl', version: 1, body: 'b', employment_conditions: 'c', is_approved: false, created_at: '2026-01-01T00:00:00Z' },
    ],
  }
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

  async function fill(deadline: string, joining: string) {
    await userEvent.selectOptions(await screen.findByLabelText(/^approved template/i), 't1')
    await userEvent.type(screen.getByLabelText('Designation'), 'Backend Engineer')
    await userEvent.type(screen.getByLabelText('Reporting location'), 'Pune office')
    await userEvent.type(screen.getByLabelText('Salary amount'), '1200000')
    await userEvent.type(screen.getByLabelText('Currency'), 'inr')
    await userEvent.type(screen.getByLabelText(/response deadline/i), deadline)
    await userEvent.type(screen.getByLabelText('Joining date'), joining)
    await userEvent.type(screen.getByLabelText('HR contact name'), 'Hema R')
    await userEvent.type(screen.getByLabelText('HR contact email'), 'hema@acme.io')
  }

  it('lists only approved selections without an offer and only approved templates', async () => {
    h.role = 'hr'
    mockGets(routes)
    renderAt('/hr/offers/new?application_id=a1', '/hr/offers/new', <OfferGenerationPage />)
    const sel = await screen.findByLabelText(/^approved selection/i)
    expect(sel).toHaveValue('a1')
    expect(within(sel).queryByText(/Has Offer/)).not.toBeInTheDocument()
    expect(within(sel).queryByText(/Rejected One/)).not.toBeInTheDocument()
    expect(within(screen.getByLabelText(/^approved template/i)).queryByText(/Draft tpl/)).not.toBeInTheDocument()
    expect(screen.getByText(/missing terms block generation/i)).toBeInTheDocument()
  })

  it('blocks a response deadline on or after the joining date', async () => {
    h.role = 'hr'
    mockGets(routes)
    renderAt('/hr/offers/new?application_id=a1', '/hr/offers/new', <OfferGenerationPage />)
    await fill(day(20), day(10))
    await userEvent.click(screen.getByRole('button', { name: /review and generate/i }))
    expect(await screen.findByText('The response deadline must be before the joining date.')).toBeInTheDocument()
    expect(h.api.post).not.toHaveBeenCalled()
  })

  it('generates the draft and opens the offer detail page', async () => {
    h.role = 'hr'
    mockGets(routes)
    h.api.post.mockResolvedValue({ data: { id: 'o77', agent: {} } })
    renderAt('/hr/offers/new?application_id=a1', '/hr/offers/new', <OfferGenerationPage />)
    await fill(day(7), day(30))
    await userEvent.click(screen.getByRole('button', { name: /review and generate/i }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Generate draft' }))
    await waitFor(() => expect(h.api.post).toHaveBeenCalled())
    expect(h.api.post.mock.calls[0][0]).toBe('/offers/generate')
    expect(h.api.post.mock.calls[0][1]).toMatchObject({ application_id: 'a1', template_id: 't1', salary_amount: 1200000, salary_currency: 'INR', salary_period: 'annual', response_deadline: day(7), joining_date: day(30) })
    expect(await screen.findByText('offer detail page')).toBeInTheDocument()
  })
})

describe('OfferAuthorizationPage', () => {
  const offer = (id: string, status: string) => ({
    id, application_id: 'a1', status, designation: 'Backend Engineer', salary_amount: 100, salary_currency: 'USD', salary_period: 'annual', joining_date: '2026-12-01',
    reporting_location: 'HQ', response_deadline: '2026-11-01', hr_contact_name: 'H', hr_contact_email: 'h@x.io', created_at: '2026-10-01T00:00:00Z', authorized_at: null,
    authorized_by_id: null, sent_at: null, has_pdf: true, generated_by_agent: 'agent_21', candidate_name: `Cand ${id}`, job_title: 'BE',
  })

  it('shows the right action per status', async () => {
    h.role = 'hr'
    mockGets({ '/offers': [offer('o1', 'draft'), offer('o2', 'authorized'), offer('o3', 'accepted'), offer('o4', 'send_failed')] })
    renderAt('/hr/offers', '/hr/offers', <OfferAuthorizationPage />)
    const row = async (name: string) => (await screen.findByRole('link', { name })).closest('tr') as HTMLElement
    expect(within(await row('Cand o1')).getByRole('button', { name: 'Authorize' })).toBeInTheDocument()
    expect(within(await row('Cand o1')).queryByRole('button', { name: /send/i })).not.toBeInTheDocument()
    expect(within(await row('Cand o2')).getByRole('button', { name: 'Send selection email' })).toBeInTheDocument()
    expect(within(await row('Cand o4')).getByRole('button', { name: 'Retry selection email' })).toBeInTheDocument()
    expect(within(await row('Cand o3')).getByText('No actions')).toBeInTheDocument()
  })

  it('authorizes after confirmation', async () => {
    h.role = 'hr'
    mockGets({ '/offers': [offer('o1', 'draft')] })
    h.api.post.mockResolvedValue({ data: {} })
    renderAt('/hr/offers', '/hr/offers', <OfferAuthorizationPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Authorize' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Authorize offer' }))
    await waitFor(() => expect(h.api.post).toHaveBeenCalledWith('/offers/o1/approve'))
  })

  it('warns that a "logged" email was not delivered', async () => {
    h.role = 'hr'
    mockGets({ '/offers': [offer('o2', 'authorized')] })
    h.api.post.mockResolvedValue({ data: { event: 'offer_authorized', offer_id: 'o2', offer_status: 'sent', email_id: 'e1', email_status: 'logged', detail: {}, workflow_id: 'w', warnings: ["EMAIL_BACKEND is 'log': the email was recorded but not delivered to a mail server."] } })
    renderAt('/hr/offers', '/hr/offers', <OfferAuthorizationPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Send selection email' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send email' }))
    await waitFor(() => expect(h.api.post).toHaveBeenCalledWith('/offers/o2/send'))
    expect(await screen.findByText(/NOT delivered to a mail server/)).toBeInTheDocument()
    expect(screen.getByText(/EMAIL_BACKEND is 'log'/)).toBeInTheDocument()
  })

  it('shows the API error when sending is refused', async () => {
    h.role = 'hr'
    mockGets({ '/offers': [offer('o2', 'authorized')] })
    h.api.post.mockRejectedValue(new Error('The selection email for this offer has already been sent'))
    renderAt('/hr/offers', '/hr/offers', <OfferAuthorizationPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Send selection email' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send email' }))
    expect(await within(screen.getByRole('dialog')).findByText('The selection email for this offer has already been sent')).toBeInTheDocument()
  })
})

describe('HR dashboard and analytics', () => {
  const routes = {
    '/hr/analytics': { pipeline, offers: { draft: 1, sent: 2, accepted: 3 }, selection_decisions: { approved: 4, rejected: 1 }, offer_acceptance_rate: 0.6 },
    '/dashboard/analytics': { role: 'hr', pipeline, jobs: { open: 1 }, applications_last_30_days: 5, applications_per_job: [], offers: {} },
    '/hr/selections/pending': [{ application_id: 'a1', candidate_name: 'Priya N', job_title: 'BE', status: 'interview', interviews: [] }],
  }

  it('dashboard shows pending selections, offers needing action and acceptance rate', async () => {
    h.role = 'hr'
    mockGets(routes)
    renderAt('/hr', '/hr', <HRDashboard />)
    expect(await screen.findByText('Pending selections')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText(/1 offer needs HR action/)).toBeInTheDocument()
  })

  it('dashboard explains when HR is not linked to a company', async () => {
    h.role = 'hr'
    mockGets({ ...routes, '/hr/analytics': new Error('Your HR account is not linked to a company'), '/dashboard/analytics': { role: 'hr', company: null }, '/hr/selections/pending': new Error('Your HR account is not linked to a company') })
    renderAt('/hr', '/hr', <HRDashboard />)
    expect(await screen.findByText('Your HR account is not linked to a company')).toBeInTheDocument()
  })

  it('analytics shows the acceptance rate and selection counts', async () => {
    h.role = 'hr'
    mockGets(routes)
    renderAt('/hr/analytics', '/hr/analytics', <RecruitmentAnalyticsPage />)
    expect(await screen.findByText('60%')).toBeInTheDocument()
    expect(screen.getByText('1 rejected by HR')).toBeInTheDocument()
  })
})
