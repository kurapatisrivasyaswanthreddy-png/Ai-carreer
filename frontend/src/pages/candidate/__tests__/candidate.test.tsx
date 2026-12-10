import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../../context/auth-context'
import { api, openProtectedFile } from '../../../services/api'
import ApplicationTrackerPage from '../ApplicationTrackerPage'
import AssistantPage from '../AssistantPage'
import CandidateDashboard from '../CandidateDashboard'
import CareerPage from '../CareerPage'
import InterviewPage from '../InterviewPage'
import InterviewResultsPage from '../InterviewResultsPage'
import JobDetailsPage from '../JobDetailsPage'
import JobDiscoveryPage from '../JobDiscoveryPage'
import JobMatchingPage from '../JobMatchingPage'
import OffersPage from '../OffersPage'
import OfferViewerPage from '../OfferViewerPage'
import ProfilePage from '../ProfilePage'
import ResumeAnalyzerPage from '../ResumeAnalyzerPage'
import ResumeResultsPage from '../ResumeResultsPage'
import RoadmapPage from '../RoadmapPage'
import SkillGapPage from '../SkillGapPage'

vi.mock('../../../services/api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  getErrorMessage: (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.'),
  openProtectedFile: vi.fn(),
}))

beforeAll(() => {
  // recharts' ResponsiveContainer needs ResizeObserver, which jsdom lacks.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

type Handler = Record<string, unknown | ((url: string, body?: unknown) => unknown)>
const m = vi.mocked(api)

/** Route mocked HTTP calls by "METHOD path-prefix"; values may be data or a function. Missing routes reject with 404-like errors. */
function mockApi(routes: Handler) {
  const resolve = (method: string) => async (url: string, body?: unknown) => {
    const key = Object.keys(routes)
      .filter((k) => k.startsWith(`${method} `) && url.startsWith(k.slice(method.length + 1)))
      .sort((a, b) => b.length - a.length)[0]
    if (!key) throw new Error(`Unmocked ${method} ${url}`)
    const v = routes[key]
    const data = typeof v === 'function' ? await (v as (u: string, b?: unknown) => unknown)(url, body) : v
    if (data instanceof Error) throw data
    return { data }
  }
  m.get.mockImplementation(resolve('GET') as never)
  m.post.mockImplementation(resolve('POST') as never)
  m.patch.mockImplementation(resolve('PATCH') as never)
  m.put.mockImplementation(resolve('PUT') as never)
  m.delete.mockImplementation(resolve('DELETE') as never)
}

const auth = { user: { id: 'u', email: 'a@x.com', full_name: 'Asha Rao', role: 'candidate' }, initializing: false } as unknown as AuthContextValue

function renderAt(path: string, pattern: string, el: ReactElement) {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={el} />
          <Route path="*" element={<p>navigated away</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

const workflow = { id: 'w', workflow_type: 't', status: 'completed', routed_agents: ['a'], correction_rounds: 0, created_at: '', started_at: null, finished_at: null }
const agent = <T,>(result: T, extra: Partial<{ warnings: string[] }> = {}) => ({
  result, warnings: extra.warnings ?? [], confidence: 0.8, workflow,
  evidence: [{ kind: 'db_record', ref: 'x', description: 'Evidence row', detail: {} }],
  validation: [{ target_agent_id: null, severity: 'warning', code: 'c', message: 'Validator warning' }],
})

const explanation = {
  formula: '50% semantic similarity + 30% skill coverage + 20% experience relevance',
  components: [
    { name: 'semantic_similarity', value: 0.8, weight: 0.5, contribution: 40, reason: 'cosine' },
    { name: 'skill_coverage', value: 0.6, weight: 0.3, contribution: 18, reason: '2 matched' },
    { name: 'experience_relevance', value: 1, weight: 0.2, contribution: 20, reason: 'meets' },
  ],
  skills: { matched: ['Python'], partial: [{ skill: 'FastAPI', via: ['Flask'] }], missing: ['AWS'] },
  embedding_model: 'mini', disclaimer: 'Compatibility describes profile-job fit. It is not the probability of being hired.',
}
const job = {
  id: 'j1', title: 'Backend Dev', company_name: 'Acme', company_id: 'c', location: 'Pune', is_remote: true, employment_type: 'full_time', category: null,
  experience_min: 1, experience_max: 3, salary_min: 50000, salary_max: 70000, salary_currency: 'USD', application_deadline: '2030-01-01', application_url: null,
  source: 'platform', source_url: 'https://example.com/j1', verification_status: 'unverified', status: 'open', published_at: '2026-01-01',
  required_skills: ['Python'], preferred_skills: ['AWS'], critical_skills: ['Python'], description: 'Full description text', description_preview: 'Preview', saved: false,
}

beforeEach(() => vi.clearAllMocks())

describe('CandidateDashboard', () => {
  it('shows readiness components, next-step links and empty states without invented numbers', async () => {
    mockApi({
      'GET /dashboard/analytics': {
        role: 'candidate',
        readiness: { score: 12.5, components: [{ name: 'resume_quality', value: 0.5, weight: 0.25, contribution: 12.5 }], missing_inputs: ['Run job matching'], computed_at: '2026-01-01T00:00:00Z', disclaimer: 'Career readiness is an internal guidance metric.' },
        resume_scores: [], top_matches: [], skill_count: 4, career_recommendations: [], learning: null, interview_scores: [], applications: {},
      },
    })
    renderAt('/', '/', <CandidateDashboard />)
    expect(screen.getByRole('heading', { name: 'Welcome, Asha Rao' })).toBeInTheDocument()
    expect(await screen.findByText('12.5 / 100')).toBeInTheDocument()
    expect(screen.getByText('Career readiness is an internal guidance metric.')).toBeInTheDocument()
    for (const l of screen.getAllByRole('link', { name: /Run job matching/ })) expect(l).toHaveAttribute('href', '/candidate/matching')
    expect(screen.getByText('No analysed resumes yet')).toBeInTheDocument()
    expect(screen.getByText('No applications yet')).toBeInTheDocument()
    expect(screen.getByText('No active roadmap')).toBeInTheDocument()
  })

  it('shows an error with retry', async () => {
    mockApi({ 'GET /dashboard/analytics': new Error('Server down') })
    renderAt('/', '/', <CandidateDashboard />)
    expect(await screen.findByText('Server down')).toBeInTheDocument()
    mockApi({ 'GET /dashboard/analytics': { role: 'candidate', readiness: { score: 0, components: [], missing_inputs: [], computed_at: '', disclaimer: 'd' }, resume_scores: [], top_matches: [], skill_count: 0, career_recommendations: [], learning: null, interview_scores: [], applications: {} } })
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('0 / 100')).toBeInTheDocument()
  })
})

describe('Resume pages', () => {
  it('validates the file type before uploading and lists resumes', async () => {
    mockApi({ 'GET /resumes': [{ id: 'r1', title: 'My CV', is_primary: true, current_version: 1, created_at: '2026-01-01', versions: [{ id: 'v1', version: 1, original_filename: 'cv.pdf', size_bytes: 2048, status: 'analyzed', quality_score: 71, created_at: '2026-01-01' }] }] })
    renderAt('/', '/', <ResumeAnalyzerPage />)
    expect(await screen.findByText('My CV')).toBeInTheDocument()
    expect(screen.getByText('71')).toBeInTheDocument()
    const user = userEvent.setup({ applyAccept: false })
    await user.upload(screen.getByLabelText('Resume file'), new File(['x'], 'notes.txt', { type: 'text/plain' }))
    await user.click(screen.getByRole('button', { name: /Upload & analyse/ }))
    expect(await screen.findByText('Only PDF and DOCX files are supported.')).toBeInTheDocument()
    expect(m.post).not.toHaveBeenCalled()
  })

  it('uploads a PDF as multipart and shows the score and agent evidence', async () => {
    mockApi({
      'GET /resumes': [],
      'POST /resumes/upload': { resume_id: 'r1', version: { id: 'v1', version: 1, original_filename: 'cv.pdf', size_bytes: 1, status: 'analyzed', quality_score: 64, created_at: '' }, analysis: agent({ score: 64, completeness: 83.3 }, { warnings: ['Low confidence'] }) },
    })
    renderAt('/', '/', <ResumeAnalyzerPage />)
    expect(await screen.findByText('No resumes yet')).toBeInTheDocument()
    await userEvent.upload(screen.getByLabelText('Resume file'), new File(['%PDF'], 'cv.pdf', { type: 'application/pdf' }))
    await userEvent.click(screen.getByRole('button', { name: /Upload & analyse/ }))
    expect(await screen.findByText('64 / 100')).toBeInTheDocument()
    expect(screen.getByText('Low confidence')).toBeInTheDocument()
    expect(screen.getByText('Evidence row')).toBeInTheDocument()
    expect(screen.getByText('Validator warning')).toBeInTheDocument()
    const fd = m.post.mock.calls[0][1] as FormData
    expect(fd.get('file')).toBeInstanceOf(File)
  })

  const analysis = {
    resume_id: 'r1', version: { id: 'v2', version: 2, original_filename: 'cv.pdf', size_bytes: 1, status: 'analyzed', quality_score: 70, created_at: '' },
    parsed: { name: 'Asha', email: 'a@x.com', phone: null, links: ['github.com/asha'], skills: [{ name: 'Python', category: 'language', evidence: 'Built APIs in Python', confidence: 0.9, sections: ['skills'] }],
      experience: [{ title_line: 'Engineer, Acme', dates: '2021 - 2023', months: 24, bullets: ['Built things'] }], education: [{ text: 'BSc CS 2020', degree: 'BSc', year: '2020' }],
      projects: ['Tracker app'], certifications: [], achievements: ['Hackathon winner'], experience_months: 24, highest_education: 'bachelor', summary: 'Backend dev' },
    analysis: { score: 70, max_score: 100, completeness: 83.3, missing_sections: ['projects'], recommendations: ['Add a phone number.'],
      components: [{ component: 'contact', weight: 10, earned: 5, reason: 'email found, phone missing' }],
      disclaimer: "This is the platform's internal, explainable resume score. It is not an official score from any commercial applicant tracking system.", analyzed_at: '2026-01-01T00:00:00Z' },
    corrections: {},
  }
  const resumes = [{ id: 'r1', title: 'My CV', is_primary: false, current_version: 2, created_at: '', versions: [1, 2].map((v) => ({ id: `v${v}`, version: v, original_filename: 'cv.pdf', size_bytes: 1, status: 'analyzed', quality_score: 60 + v, created_at: '' })) }]

  it('renders the full analysis, saves corrections, compares versions and deletes with confirmation', async () => {
    mockApi({
      'GET /resumes/r1/analysis': analysis,
      'GET /resumes/r1/compare': { from_version: 1, to_version: 2, score_change: 4.5, scores: { from: 61, to: 65.5 }, skills_added: ['Docker'], skills_removed: [], sections_added: [], sections_removed: [], word_count: { from: 300, to: 340 } },
      'GET /resumes': resumes,
      'PATCH /resumes/r1/corrections': { parsed: { ...analysis.parsed, phone: '+1 555' }, analysis: { ...analysis.analysis, score: 75 } },
      'DELETE /resumes/r1': { message: 'ok' },
    })
    renderAt('/candidate/resume/r1', '/candidate/resume/:resumeId', <ResumeResultsPage />)
    expect(await screen.findByText('70 / 100')).toBeInTheDocument()
    expect(screen.getByText(analysis.analysis.disclaimer)).toBeInTheDocument()
    expect(screen.getByText('email found, phone missing')).toBeInTheDocument()
    expect(screen.getByText('“Built APIs in Python”')).toBeInTheDocument()
    expect(screen.getByText('Hackathon winner')).toBeInTheDocument()
    expect(screen.getByText('Add a phone number.')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Phone'), '+1 555')
    await userEvent.click(screen.getByRole('button', { name: /Save corrections/ }))
    expect(await screen.findByText('75 / 100')).toBeInTheDocument()
    expect(m.patch).toHaveBeenCalledWith('/resumes/r1/corrections', { skills: ['Python'], phone: '+1 555' }, { params: { version: 2 } })

    await userEvent.click(await screen.findByRole('button', { name: 'Compare' }))
    expect(await screen.findByText('+4.5')).toBeInTheDocument()
    expect(screen.getByText('Docker')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Delete/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))
    expect(await screen.findByText('navigated away')).toBeInTheDocument()
  })

  it('offers re-analysis when a version has not been analysed', async () => {
    mockApi({
      'GET /resumes/r1/analysis': new Error('This resume version has not been analysed yet'),
      'GET /resumes': resumes,
      'POST /resumes/r1/analyze': agent({ score: 1 }),
    })
    renderAt('/candidate/resume/r1', '/candidate/resume/:resumeId', <ResumeResultsPage />)
    expect(await screen.findByText('This resume version has not been analysed yet')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Re-analyse/ }))
    await waitFor(() => expect(m.post).toHaveBeenCalledWith('/resumes/r1/analyze', null, { params: { version: 2 } }))
  })
})

describe('Jobs', () => {
  it('filters, shows provenance on every job, toggles save and paginates', async () => {
    mockApi({ 'GET /jobs?': (url: string) => ({ total: 25, limit: 20, offset: Number(new URLSearchParams(url.split('?')[1]).get('offset')), items: [job] }), 'POST /jobs/j1/save': { saved: true } })
    renderAt('/', '/', <JobDiscoveryPage />)
    expect(await screen.findByText('Backend Dev')).toBeInTheDocument()
    expect(screen.getByText('unverified')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'platform' })).toHaveAttribute('rel', 'noopener noreferrer')
    await userEvent.type(screen.getByLabelText('Skill'), 'Python')
    await userEvent.selectOptions(screen.getByLabelText('Remote'), 'true')
    await userEvent.click(screen.getByRole('button', { name: /Search/ }))
    await waitFor(() => expect(m.get).toHaveBeenLastCalledWith('/jobs?limit=20&offset=0&remote=true&skill=Python'))
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }))
    expect(await screen.findByRole('button', { name: 'Remove from saved' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(m.get).toHaveBeenLastCalledWith('/jobs?limit=20&offset=20&remote=true&skill=Python'))
  })

  it('runs AI discovery and shows flags; shows saved empty state', async () => {
    mockApi({
      'GET /jobs?': { total: 0, limit: 20, offset: 0, items: [] },
      'GET /jobs/saved': [],
      'POST /jobs/discover': agent({ jobs: [{ job_id: 'j1', title: 'Found Job', company: 'Acme', location: null, is_remote: true, source: 'remotive', source_url: null, verification_status: 'flagged', similarity: 0.5, deadline: null, skills: [], flags: ['unverified source'] }], expired_closed: 0, total_open: 1, strategy: 'filters only' }),
    })
    renderAt('/', '/', <JobDiscoveryPage />)
    expect(await screen.findByText('No jobs match these filters')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /AI discover/ }))
    expect(await screen.findByText('Found Job')).toBeInTheDocument()
    expect(screen.getByText('unverified source')).toBeInTheDocument()
    expect(screen.getByText('flagged')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Saved jobs' }))
    expect(await screen.findByText('No saved jobs')).toBeInTheDocument()
  })

  it('job details: skills, explanation, save for later then apply, and API errors', async () => {
    mockApi({
      'GET /jobs/j1': { ...job, match: { final_score: 77, explanation } },
      'POST /applications': (_u: string, body: unknown) => ((body as { save_only: boolean }).save_only ? { id: 'a1', status: 'saved' } : new Error('You already have an application for this job')),
    })
    renderAt('/candidate/jobs/j1', '/candidate/jobs/:jobId', <JobDetailsPage />)
    expect(await screen.findByText('Full description text')).toBeInTheDocument()
    expect(screen.getByText(explanation.disclaimer)).toBeInTheDocument()
    expect(screen.getByText('FastAPI (via Flask)')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save for later' }))
    expect(await screen.findByText(/You can still apply below/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Cover letter/), 'Hello')
    await userEvent.click(screen.getByRole('button', { name: /Apply/ }))
    expect(await screen.findByText('You already have an application for this job')).toBeInTheDocument()
    expect(m.post).toHaveBeenLastCalledWith('/applications', { job_id: 'j1', cover_letter: 'Hello', save_only: false })
  })

  it('matching: shows stored matches, then a fresh run with formula, disclaimer and validation', async () => {
    const mt = { job_id: 'j1', title: 'Backend Dev', company: 'Acme', final_score: 77, semantic_similarity: 0.8, skill_coverage: 0.6, experience_relevance: 1, explanation }
    mockApi({ 'GET /jobs/matches': [{ ...mt, updated_at: '2026-01-01' }], 'POST /jobs/match': agent({ matches: [{ ...mt, final_score: 81 }], formula: '0.5*a', embedding_model: 'mini', disclaimer: 'not the probability of being hired' }) })
    renderAt('/', '/', <JobMatchingPage />)
    expect(await screen.findByText('77')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Run matching/ }))
    expect(await screen.findByText('81')).toBeInTheDocument()
    expect(screen.getByText('0.5*a')).toBeInTheDocument()
    expect(screen.getByText('Validator warning')).toBeInTheDocument()
  })

  it('matching: shows the missing-resume error from the agent', async () => {
    mockApi({ 'GET /jobs/matches': [], 'POST /jobs/match': new Error('Upload and analyse a resume first') })
    renderAt('/', '/', <JobMatchingPage />)
    expect(await screen.findByText('No matches yet')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Run matching/ }))
    expect(await screen.findByText('Upload and analyse a resume first')).toBeInTheDocument()
  })
})

describe('Skills, career and roadmap', () => {
  const gapRow = { skill: 'Docker', category: 'devops', importance: 'required', is_critical: true, status: 'missing', related_skills_held: [], estimated_hours: 20, priority: 'critical' }
  it('skill gap for a career path, then hands the target to the roadmap page', async () => {
    mockApi({
      'GET /skills/career-paths': [{ name: 'Backend Developer', summary: 'APIs', core: [], supporting: [], progression: [] }],
      'GET /jobs/matches': [], 'GET /jobs/saved': [],
      'POST /skills/analyze': agent({ target: { type: 'career_path', name: 'Backend Developer' }, matching: ['Python'], partial: [], missing: ['Docker'], critical_missing: ['Docker'], required_coverage: 0.5, preferred_coverage: null, overall_coverage: 0.5, total_learning_hours: 20, prioritised_gaps: [gapRow], skills: [gapRow] }),
    })
    renderAt('/', '/', <SkillGapPage />)
    await userEvent.selectOptions(await screen.findByLabelText('Career path'), 'Backend Developer')
    await userEvent.click(screen.getByRole('button', { name: 'Analyse gap' }))
    expect(await screen.findAllByText('50%')).toHaveLength(2)
    expect(within(screen.getByText('Preferred coverage').parentElement!).getByText('—')).toBeInTheDocument() // null is not invented
    expect(screen.getByRole('cell', { name: /Docker/ })).toBeInTheDocument()
    expect(m.post).toHaveBeenCalledWith('/skills/analyze', { career_path: 'Backend Developer' })
    await userEvent.click(screen.getByRole('button', { name: /Generate roadmap/ }))
    expect(await screen.findByText('navigated away')).toBeInTheDocument()
  })

  it('roadmap: prefilled target, generate, toggle a task updates progress', async () => {
    const roadmap = { id: 'rm', target_role: 'Backend Developer', weekly_hours: 6, total_weeks: 1, status: 'active', created_at: '', rationale: null,
      progress: { tasks_total: 1, tasks_completed: 0, hours_total: 4, hours_completed: 0, percent: 0 },
      modules: [{ id: 'm1', week: 1, title: 'Docker basics', objectives: ['Run containers'], prerequisites: [], project: 'Containerise an app', study_hours: 4,
        tasks: [{ id: 't1', title: 'Read docs', task_type: 'read', estimated_hours: 4, is_completed: false, completed_at: null, notes: null, resource: { title: 'Docker docs', url: 'https://docs.docker.com', provider: 'Docker' } }] }] }
    mockApi({
      'GET /roadmap': [], 'GET /skills/career-paths': [{ name: 'Backend Developer', summary: '', core: [], supporting: [], progression: [] }], 'GET /jobs/matches': [],
      'POST /roadmap/generate': { ...agent({}), roadmap },
      'PATCH /roadmap/tasks/t1': { task_id: 't1', is_completed: true, progress: { ...roadmap.progress, tasks_completed: 1, hours_completed: 4, percent: 100 } },
    })
    render(
      <MemoryRouter initialEntries={[{ pathname: '/r', state: { target: { career_path: 'Backend Developer' } } }]}>
        <Routes><Route path="/r" element={<RoadmapPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText('No active roadmap')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Career path')).toHaveValue('Backend Developer'))
    await userEvent.type(screen.getByLabelText(/Hours per week/), '6')
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText(/Docker basics/)).toBeInTheDocument()
    expect(m.post).toHaveBeenCalledWith('/roadmap/generate', { career_path: 'Backend Developer', weekly_hours: 6 })
    expect(screen.getByRole('link', { name: /Docker docs/ })).toHaveAttribute('href', 'https://docs.docker.com')
    await userEvent.click(screen.getByLabelText(/Read docs/))
    expect(await screen.findByText(/1\/1 tasks, 4\/4 h/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Read docs/)).toBeChecked()
  })

  it('career: recommendations with O*NET link, certifications warning, salary "no estimate" reasons', async () => {
    mockApi({
      'GET /skills/career-paths': [],
      'POST /career/recommendations': agent({ recommendations: [{ career_path: 'Data Analyst', fit_score: 64.2, summary: 'Analyse data', reasons: ['You have 2 of 4 core skills'], matched_skills: ['SQL'], missing_skills: ['Tableau'], progression: ['Analyst', 'Senior'],
        details: { core_coverage: 0.5, supporting_coverage: 0.2, semantic_similarity: 0.3, formula: '60% core', onet_reference: 'https://www.onetonline.org/link/summary/15-2051.01', embedding_model: 'mini' } }] }),
      'POST /career/certifications': agent({ recommendations: [{ name: 'AWS CCP', provider: 'AWS', official_url: 'https://aws.amazon.com/cert', skills: [], level: 'foundational', recommended_experience: '6 months', career_paths: [], matching_skills: ['AWS'], already_held: false, relevance: 1 }], held: [] }, { warnings: ['Exam fees and formats change; check the official page before registering.'] }),
      'GET /career/salary': agent({ filters: {}, results: [{ currency: 'USD', sample_size: 2, estimate: null, reason: 'fewer than 3 listings' }], method: 'midpoint', disclaimer: 'Not actual pay data.' }),
    })
    renderAt('/', '/', <CareerPage />)
    await userEvent.click(screen.getByRole('button', { name: /Generate/ }))
    expect(await screen.findByText('Analyse data')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /O\*NET/ })).toHaveAttribute('href', 'https://www.onetonline.org/link/summary/15-2051.01')
    await userEvent.selectOptions(screen.getByLabelText(/Career path/), 'Data Analyst')
    await userEvent.click(screen.getByRole('button', { name: 'Find certifications' }))
    expect(await screen.findByText('Exam fees and formats change; check the official page before registering.')).toBeInTheDocument()
    expect(m.post).toHaveBeenLastCalledWith('/career/certifications', null, { params: { career_path: 'Data Analyst' } })
    await userEvent.type(screen.getByLabelText('Role'), 'analyst')
    await userEvent.click(screen.getByRole('button', { name: 'Get insight' }))
    expect(await screen.findByText(/No estimate: fewer than 3 listings/)).toBeInTheDocument()
    expect(screen.getByText('Not actual pay data.')).toBeInTheDocument()
    expect(m.get).toHaveBeenLastCalledWith('/career/salary', { params: { role: 'analyst' } })
  })
})

describe('Interview', () => {
  const q = { id: 'q1', position: 0, category: 'technical', skill: 'Python', difficulty: 'easy', question: 'What is a list?', source: 'bank', answer: null, feedback: null }
  const feedback = { technical_accuracy: 7, relevance: 8, clarity: 6, completeness: 5, problem_solving: 4, overall: 6.2, covered_points: ['mutable'], missed_points: ['ordered'], suggestions: ['Mention ordering'], evaluator_version: 'v1' }
  it('generates a session, evaluates an answer and shows the five criteria', async () => {
    const session = { id: 's1', target_role: 'Dev', job_id: null, status: 'in_progress', overall_score: null, summary: null, created_at: '2026-01-01', questions: [q] }
    mockApi({
      'GET /interview/history': [], 'GET /jobs/matches': [],
      'POST /interview/generate': { ...agent({ session_id: 's1', preparation_tips: [{ tip: 'Practise aloud', source: 'Guide' }] }), session },
      'POST /interview/evaluate': { question_id: 'q1', ...feedback, session_status: 'completed', session_score: 6.2 },
    })
    renderAt('/', '/', <InterviewPage />)
    expect(await screen.findByText('No sessions yet')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('What is a list?')).toBeInTheDocument()
    expect(screen.getByText('Practise aloud')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Your answer/), 'A mutable sequence')
    await userEvent.click(screen.getByRole('button', { name: 'Evaluate answer' }))
    expect(await screen.findByText('Overall: 6.2 / 10')).toBeInTheDocument()
    for (const label of ['Technical accuracy', 'Relevance', 'Clarity', 'Completeness', 'Problem solving']) expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByText('ordered')).toBeInTheDocument()
    expect(screen.getByText(/session score 6.2/)).toBeInTheDocument()
  })

  it('results page shows category summary and focus areas', async () => {
    mockApi({ 'GET /interview/sessions/s1': { id: 's1', target_role: 'Dev', job_id: null, status: 'completed', overall_score: 6.2, created_at: '2026-01-01',
      summary: { answered: 1, total: 1, by_category: { technical: 6.2 }, focus_areas: ['Python: ordered'] }, questions: [{ ...q, answer: 'A mutable sequence', feedback }] } })
    renderAt('/i/s1', '/i/:sessionId', <InterviewResultsPage />)
    expect(within((await screen.findByText('Overall score')).parentElement!).getByText('6.2 / 10')).toBeInTheDocument()
    expect(screen.getByText('Python: ordered')).toBeInTheDocument()
    expect(screen.getByText('A mutable sequence')).toBeInTheDocument()
  })
})

describe('Applications', () => {
  const app = { id: 'a1', job_id: 'j1', candidate_id: 'c', status: 'applied', applied_at: '2026-01-01', created_at: '', last_activity_at: '2026-01-01', follow_up_at: null, candidate_notes: null, cover_letter: null, resume_version_id: null, job: { title: 'Backend Dev', company_name: 'Acme', location: null, status: 'open' } }
  it('filters by status, shows reminders, opens details and withdraws after confirmation', async () => {
    const pipeline = { saved: 0, applied: 1, under_review: 0, shortlisted: 0, interview: 0, offered: 0, rejected: 0, offer_accepted: 0, offer_declined: 0, withdrawn: 0 }
    mockApi({
      'GET /applications?': { items: [app], pipeline, reminders: { follow_ups_due: ['a1'], inactive_30_days: [] } },
      'GET /applications/a1': { ...app, history: [{ from: null, to: 'applied', at: '2026-01-01T00:00:00Z', note: null }] },
      'PATCH /applications/a1': (_u: string, body: unknown) => ({ ...app, ...(body as object) }),
    })
    renderAt('/', '/', <ApplicationTrackerPage />)
    expect(await screen.findByText('Backend Dev')).toBeInTheDocument()
    expect(screen.getByText(/1 follow-up reminder/)).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(11)
    await userEvent.click(screen.getByRole('tab', { name: /Withdrawn/ }))
    expect(screen.getByText(/No applications with status/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /All/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Expand details' }))
    await userEvent.type(await screen.findByLabelText(/My notes/), 'Call recruiter')
    await userEvent.click(screen.getByRole('button', { name: 'Save notes' }))
    await waitFor(() => expect(m.patch).toHaveBeenCalledWith('/applications/a1', { candidate_notes: 'Call recruiter' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw application' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Confirm withdrawal' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, withdraw' }))
    await waitFor(() => expect(m.patch).toHaveBeenLastCalledWith('/applications/a1', { status: 'withdrawn' }))
  })
})

describe('Offers', () => {
  const offer = { id: 'o1', application_id: 'a1', status: 'sent', designation: 'Engineer', salary_amount: 60000, salary_currency: 'USD', salary_period: 'annual', joining_date: '2030-02-01',
    reporting_location: 'Pune office', response_deadline: '2030-01-15', hr_contact_name: 'Hema', hr_contact_email: 'hr@acme.com', created_at: '', authorized_at: '', authorized_by_id: 'h',
    sent_at: '2026-01-01', has_pdf: true, generated_by_agent: 'agent_21', letter_text: 'Dear Asha, we are pleased...', employment_conditions: 'Probation of 6 months.', company_name: 'Acme', response: null }

  it('lists offers and shows the empty state', async () => {
    mockApi({ 'GET /offers': [] })
    renderAt('/', '/', <OffersPage />)
    expect(await screen.findByText('No offers yet')).toBeInTheDocument()
  })

  it('requires the review checkbox and a confirmation step, then shows joining info', async () => {
    mockApi({
      'GET /offers/o1': offer,
      'POST /offers/o1/respond': { id: 'o1', status: 'accepted', joining: { joining_date: '2030-02-01', reporting_location: 'Pune office', hr_contact_name: 'Hema', hr_contact_email: 'hr@acme.com' } },
    })
    renderAt('/o/o1', '/o/:offerId', <OfferViewerPage />)
    expect(await screen.findByText('Dear Asha, we are pleased...')).toBeInTheDocument()
    expect(screen.getByText('Probation of 6 months.')).toBeInTheDocument()
    const accept = screen.getByRole('button', { name: 'Accept' })
    expect(accept).toBeDisabled()
    await userEvent.click(screen.getByLabelText('I have reviewed the full offer and employment conditions'))
    await userEvent.click(accept)
    expect(m.post).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm acceptance' }))
    expect(await screen.findByText('You accepted this offer.')).toBeInTheDocument()
    expect(screen.getByText('Report to: Pune office')).toBeInTheDocument()
    expect(m.post).toHaveBeenCalledWith('/offers/o1/respond', { decision: 'accepted', reason: null, confirm_reviewed_terms: true })
    await userEvent.click(screen.getByRole('button', { name: /Download PDF/ }))
    expect(openProtectedFile).toHaveBeenCalledWith('/offers/o1/pdf', 'offer-o1.pdf')
  })

  it('does not allow answering an offer that is past its deadline or already answered', async () => {
    mockApi({ 'GET /offers/o1': { ...offer, response_deadline: '2020-01-01' } })
    const { unmount } = renderAt('/o/o1', '/o/:offerId', <OfferViewerPage />)
    expect(await screen.findByText('The response deadline has passed.')).toBeInTheDocument()
    unmount()
    mockApi({ 'GET /offers/o1': { ...offer, status: 'declined', response: { decision: 'declined', reason: 'Relocating', at: '2026-01-02T00:00:00Z' } } })
    renderAt('/o/o1', '/o/:offerId', <OfferViewerPage />)
    expect(await screen.findByText(/You declined this offer/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  })
})

describe('Assistant and profile', () => {
  it('keeps the conversation and renders answer, next steps, sources and generator', async () => {
    mockApi({ 'POST /assistant/ask': agent({ answer: 'Line one\n\nLine two', next_steps: ['Run job matching'], goals: [], sources: [{ title: 'Resume guide', heading: 'Bullets', path: 'p', version: '1', excerpt: 'Use action verbs' }], generated_by: 'extractive' }) })
    renderAt('/', '/', <AssistantPage />)
    const box = screen.getByLabelText('Your question')
    await userEvent.type(box, 'Hi')
    expect(screen.getByRole('button', { name: /Ask/ })).toBeDisabled()
    await userEvent.type(box, ' there{Enter}')
    expect(await screen.findByText(/Line one/)).toBeInTheDocument()
    expect(screen.getByText('Hi there')).toBeInTheDocument()
    expect(screen.getByText('Run job matching')).toBeInTheDocument()
    expect(screen.getByText('Use action verbs')).toBeInTheDocument()
    expect(screen.getByText('extractive (no LLM)')).toBeInTheDocument()
  })

  it('validates and saves the profile, and reports unrecognised skills', async () => {
    const profile = { id: 'u', email: 'a@x.com', full_name: 'Asha Rao', role: 'candidate', headline: null, phone: null, location: null, years_experience: 2, education_level: null, target_roles: ['Backend Developer'], career_goals: null, weekly_study_hours: 8, linkedin_url: null, github_url: null, skills: ['Python'] }
    mockApi({
      'GET /profile': profile,
      'GET /skills': [{ id: 's', name: 'PostgreSQL', category: 'db', aliases: [], learning_hours: 10 }],
      'PATCH /profile': (_u: string, body: unknown) => ({ ...profile, ...(body as object) }),
      'PUT /profile/skills': { skills: ['Python', 'PostgreSQL'], unrecognised: ['Blorp'] },
    })
    renderAt('/', '/', <ProfilePage />)
    expect(await screen.findByDisplayValue('Asha Rao')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('LinkedIn URL'), 'not a url')
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Enter a full URL starting with https://')).toBeInTheDocument()
    expect(m.patch).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText('LinkedIn URL'))
    await userEvent.type(screen.getByLabelText('LinkedIn URL'), 'https://linkedin.com/in/asha')
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument()
    expect(m.patch).toHaveBeenCalledWith('/profile', expect.objectContaining({ linkedin_url: 'https://linkedin.com/in/asha', years_experience: 2, weekly_study_hours: 8, target_roles: ['Backend Developer'], headline: null }))

    const skillBox = screen.getByLabelText('Your skills')
    await userEvent.type(skillBox, 'Po')
    await waitFor(() => expect(m.get).toHaveBeenCalledWith('/skills?q=Po'))
    await userEvent.type(skillBox, 'stgreSQL{Enter}Blorp{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Save skills' }))
    expect(await screen.findByText(/Not recognised.*Blorp/)).toBeInTheDocument()
    expect(m.put).toHaveBeenCalledWith('/profile/skills', { skills: ['Python', 'PostgreSQL', 'Blorp'] })
  })
})
