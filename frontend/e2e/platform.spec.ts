import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import path from 'node:path'

const API = process.env.E2E_API_URL ?? 'http://localhost:8000/api'
const HR = { email: process.env.E2E_HR_EMAIL ?? '', password: process.env.E2E_HR_PASSWORD ?? '' }
const REC = { email: process.env.E2E_RECRUITER_EMAIL ?? '', password: process.env.E2E_RECRUITER_PASSWORD ?? '' }
const RUN = Date.now().toString(36)
const CANDIDATE = { email: `e2e-${RUN}@example.com`, password: 'E2ePassw0rd', name: 'Asha Rao' }

// Tokens are cached per user: the backend rate-limits logins (10/min per IP), which these tests respect.
const tokens = new Map<string, string>()

async function apiToken(request: APIRequestContext, email: string, password: string): Promise<string> {
  const cached = tokens.get(email)
  if (cached) return cached
  const r = await request.post(`${API}/auth/login`, { data: { email, password } })
  expect(r.ok(), await r.text()).toBeTruthy()
  const token = (await r.json()).access_token as string
  tokens.set(email, token)
  return token
}

async function uiLogin(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))
}

const isoDay = (days: number) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10)

test.describe.serial('full platform journey', () => {
  let jobId = ''
  let applicationId = ''
  let offerId = ''

  test.beforeAll(() => {
    if (!HR.email || !REC.email) throw new Error('Set E2E_HR_EMAIL/E2E_HR_PASSWORD and E2E_RECRUITER_EMAIL/E2E_RECRUITER_PASSWORD')
  })

  test('landing page shows live API status', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Understand your skills')
    await expect(page.getByText('API and database online')).toBeVisible()
  })

  test('recruiter posts a job through the UI', async ({ page }) => {
    await uiLogin(page, REC.email, REC.password)
    await expect(page).toHaveURL(/\/recruiter/)
    // Create through the API with a unique title (form flows are covered by unit tests), then verify it in the UI.
    const token = await apiToken(page.request, REC.email, REC.password)
    const r = await page.request.post(`${API}/recruiter/jobs`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        title: `Backend Python Developer ${RUN}`,
        description: 'Build REST APIs with Python, FastAPI and PostgreSQL. Docker and Git are used daily. Kubernetes experience is a plus.',
        location: 'Bengaluru', experience_min: 2, experience_max: 6, salary_min: 1200000, salary_max: 1800000, salary_currency: 'INR',
        application_deadline: isoDay(30), required_skills: ['Python', 'FastAPI', 'PostgreSQL', 'Docker'], preferred_skills: ['Kubernetes'], critical_skills: ['Python'],
      },
    })
    expect(r.status(), await r.text()).toBe(201)
    jobId = (await r.json()).id
    await page.goto('/recruiter/jobs')
    await expect(page.getByText(`Backend Python Developer ${RUN}`)).toBeVisible()
  })

  test('candidate registers, uploads a resume and sees the AI analysis', async ({ page }) => {
    await page.goto('/register')
    await page.getByLabel('Full name').fill(CANDIDATE.name)
    await page.getByLabel('Email').fill(CANDIDATE.email)
    await page.getByLabel('Password', { exact: true }).fill(CANDIDATE.password)
    await page.getByLabel('Confirm password').fill(CANDIDATE.password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page).toHaveURL(/\/candidate/)
    await expect(page.getByText(`Welcome, ${CANDIDATE.name}`)).toBeVisible()

    await page.goto('/candidate/resume')
    await page.getByLabel('Resume file').setInputFiles(path.join(import.meta.dirname, 'fixtures', 'resume.pdf'))
    await page.locator('form').getByRole('button', { name: /upload/i }).click()
    await page.getByRole('button', { name: /view (full )?(results|analysis)/i }).first().click()
    await expect(page.getByText('FastAPI').locator('visible=true').first()).toBeVisible()
    await expect(page.getByText(/not an official score/i).locator('visible=true').first()).toBeVisible()
  })

  test('candidate runs semantic matching and applies', async ({ page }) => {
    await uiLogin(page, CANDIDATE.email, CANDIDATE.password)
    await page.goto('/candidate/matching')
    await page.getByRole('button', { name: 'Run matching' }).click()
    await expect(page.getByText(`Backend Python Developer ${RUN}`).locator('visible=true').first()).toBeVisible()
    await expect(page.getByText(/not the probability of being hired/i).locator('visible=true').first()).toBeVisible()

    await page.goto(`/candidate/jobs/${jobId}`)
    await page.getByRole('button', { name: /^apply/i }).first().click()
    const confirm = page.getByRole('button', { name: /(submit|confirm|send) application/i })
    if (await confirm.isVisible().catch(() => false)) await confirm.click()
    await page.goto('/candidate/applications')
    await expect(page.getByText(`Backend Python Developer ${RUN}`).locator('visible=true').first()).toBeVisible()
  })

  test('recruiter shortlists and schedules an interview (API), HR approves selection in the UI', async ({ page }) => {
    const rec = await apiToken(page.request, REC.email, REC.password)
    const apps = await (await page.request.get(`${API}/recruiter/applications?job_id=${jobId}`, { headers: { Authorization: `Bearer ${rec}` } })).json()
    applicationId = apps.items[0].id
    const auth = { Authorization: `Bearer ${rec}` }
    expect((await page.request.patch(`${API}/applications/${applicationId}`, { headers: auth, data: { status: 'shortlisted' } })).ok()).toBeTruthy()
    const iv = await page.request.post(`${API}/recruiter/interviews`, { headers: auth, data: { application_id: applicationId, round_name: 'Technical', starts_at: new Date(Date.now() + 86400_000).toISOString() } })
    expect(iv.status(), await iv.text()).toBe(201)

    await uiLogin(page, HR.email, HR.password)
    await page.goto('/hr/selections')
    const row = page.locator('li, tr, article, section').filter({ hasText: CANDIDATE.name }).filter({ hasText: RUN }).first()
    await row.getByRole('button').first().click()
    await page.getByLabel(/Justification/).fill('Strong technical interview and full skill coverage for the role.')
    for (const box of await page.getByRole('checkbox').all()) if (!(await box.isChecked())) await box.check()
    await page.getByRole('button', { name: /^approve/i }).last().click()
    await page.getByRole('button', { name: 'Record approval', exact: true }).click()
    await expect(page.getByText(/approved/i).locator('visible=true').first()).toBeVisible()
  })

  test('HR generates, authorizes and sends the offer through Agent 21', async ({ page }) => {
    const hr = await apiToken(page.request, HR.email, HR.password)
    const auth = { Authorization: `Bearer ${hr}` }
    // Ensure an approved template exists (template UI is covered by unit tests).
    const defaults = await (await page.request.get(`${API}/hr/templates/default-body`, { headers: auth })).json()
    const t = await (await page.request.post(`${API}/hr/templates`, { headers: auth, data: { name: `E2E ${RUN}`, body: defaults.body, employment_conditions: 'Six-month probation. Thirty days notice period. Company policies apply.' } })).json()
    expect((await page.request.post(`${API}/hr/templates/${t.id}/approve`, { headers: auth })).ok()).toBeTruthy()

    await uiLogin(page, HR.email, HR.password)
    await page.goto('/hr/offers/new')
    const sel = page.getByLabel('Approved selection')
    await sel.selectOption({ label: (await sel.locator('option').filter({ hasText: RUN }).first().textContent()) ?? '' })
    await page.getByLabel('Approved template').selectOption({ label: (await page.getByLabel('Approved template').locator('option').filter({ hasText: `E2E ${RUN}` }).first().textContent()) ?? '' })
    await page.getByLabel('Designation').fill('Backend Engineer')
    await page.getByLabel('Reporting location').fill('Orbit Software, MG Road, Bengaluru')
    await page.getByLabel('Salary amount').fill('1650000')
    await page.getByLabel('Currency').fill('INR')
    await page.getByLabel(/^Response deadline/).fill(isoDay(10))
    await page.getByLabel('Joining date', { exact: true }).fill(isoDay(45))
    await page.getByLabel('HR contact name').fill('Hema HR')
    await page.getByLabel('HR contact email').fill('hr@orbit.example')
    await page.getByRole('button', { name: 'Review and generate draft' }).click()
    await page.getByRole('button', { name: 'Generate draft', exact: true }).click()
    await expect(page).toHaveURL(/\/hr\/offers\/[0-9a-f-]{36}/)
    offerId = page.url().split('/').pop() ?? ''
    await expect(page.getByText(/We are pleased to offer you the position of Backend Engineer/)).toBeVisible()

    await page.getByRole('button', { name: 'Authorize' }).first().click()
    await page.getByRole('button', { name: 'Authorize offer', exact: true }).click()
    await expect(page.getByText(/authorized/i).locator('visible=true').first()).toBeVisible()
    await page.getByRole('button', { name: /send/i }).first().click()
    await page.getByRole('button', { name: 'Send email', exact: true }).click()
    // Dev email backend is "log": the UI must say it was recorded, not delivered.
    await expect(page.getByText(/not delivered|logged/i).locator('visible=true').first()).toBeVisible()

    // Duplicate-send prevention at the API.
    const again = await page.request.post(`${API}/offers/${offerId}/send`, { headers: auth })
    expect(again.status()).toBe(409)
  })

  test('candidate reviews the full offer and accepts', async ({ page }) => {
    await uiLogin(page, CANDIDATE.email, CANDIDATE.password)
    await page.goto(`/candidate/offers/${offerId}`)
    await expect(page.getByText(/Six-month probation/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Accept' })).toBeDisabled()
    await page.getByRole('checkbox').first().check()
    await page.getByRole('button', { name: 'Accept' }).click()
    await page.getByRole('alertdialog', { name: 'Confirm response' }).getByRole('button').first().click()
    await expect(page.getByText(/MG Road/).locator('visible=true').first()).toBeVisible()

    const token = await apiToken(page.request, CANDIDATE.email, CANDIDATE.password)
    const offer = await (await page.request.get(`${API}/offers/${offerId}`, { headers: { Authorization: `Bearer ${token}` } })).json()
    expect(offer.status).toBe('accepted')
  })

  test('role guards redirect a candidate away from HR and admin pages', async ({ page }) => {
    await uiLogin(page, CANDIDATE.email, CANDIDATE.password)
    await page.goto('/hr/selections')
    await expect(page).toHaveURL(/\/candidate$/)
    await page.goto('/admin/agents')
    await expect(page).toHaveURL(/\/candidate$/)
  })
})
