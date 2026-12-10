/** Shapes for recruiter/HR endpoints (backend/app/api/routes/recruiter.py, hr.py, admin.py /dashboard/analytics). */
import type { Application, Job, Offer } from './api'

export type Counts = Record<string, number>

export interface Company {
  id: string
  name: string
  website: string | null
  industry: string | null
  location: string | null
  description: string | null
  hr_contact_email: string | null
  is_verified: boolean
}

/** GET /dashboard/analytics for recruiter/hr. `company` is null (and nothing else present) until a company is set up. */
export interface StaffDashboard {
  role: string
  company?: null
  pipeline?: Counts
  jobs?: Counts
  applications_last_30_days?: number
  applications_per_job?: { title: string; count: number }[]
  offers?: Counts
}

export interface StaffJob extends Job {
  applicant_count: number
}

export interface FairnessFinding {
  category: string
  match: string
  context: string
}

/** POST /recruiter/jobs response: the full job plus creation metadata. */
export interface JobCreateResult extends Job {
  duplicate_of: string | null
  fairness_findings: FairnessFinding[]
  unrecognised_skills: string[]
}

export interface StaffApplication extends Application {
  candidate_name: string
  recruiter_notes: string | null
}

export interface StaffApplicationList {
  items: StaffApplication[]
  pipeline: Counts
}

export interface InterviewScheduleSlot {
  starts_at: string
  duration_minutes: number
  location_or_link: string | null
}

export interface CandidateInterview {
  id: string
  round_name: string
  status: string
  rating: number | null
  recommendation: string | null
  assessment: string | null
  schedules: InterviewScheduleSlot[]
}

export interface ParsedSkill {
  name: string
  category: string
  evidence: string
  confidence: number
  sections: string[]
}

export interface ParsedResume {
  name?: string | null
  links?: string[]
  sections_found?: string[]
  summary?: string | null
  skills?: ParsedSkill[]
  experience?: { title_line: string; dates: string | null; months: number | null; bullets: string[] }[]
  experience_months?: number | null
  education?: { text: string; degree: string; year: string | null }[]
  highest_education?: string | null
  projects?: string[]
  certifications?: string[]
  achievements?: string[]
  tools?: string[]
}

export interface CandidateDetails {
  application: Application & { recruiter_notes: string | null }
  candidate: { id: string; full_name: string }
  resume: { version_id: string; quality_score: number | null; parsed: ParsedResume | null } | null
  interviews: CandidateInterview[]
}

export interface StaffInterview {
  id: string
  application_id: string
  candidate_name: string
  job_title: string
  round_name: string
  status: string
  rating: number | null
  recommendation: string | null
  starts_at: string | null
  location_or_link: string | null
}

export interface PipelineSummary {
  applications: Counts
  jobs: Counts
}

/** Agent 9 (RecruiterHRIntelligenceAgent) output: GET /recruiter/jobs/{id}/candidates `result`. */
export interface ReviewCandidate {
  application_id: string
  candidate_name: string
  status: string
  summary: string[]
  match: { final_score: number; semantic_similarity: number; skill_coverage: number; experience_relevance: number } | null
  evidence: { skill: string; resume_excerpt: string }[]
  resume_version_id?: string
}

export interface CandidateReview {
  job_id: string
  job_title: string
  candidates: ReviewCandidate[]
  notes: string[]
}

export interface HRAnalytics {
  pipeline: Counts
  offers: Counts
  selection_decisions: Counts
  offer_acceptance_rate: number | null
}

export interface PendingSelection {
  application_id: string
  candidate_name: string
  job_title: string
  status: string
  interviews: { round: string; status: string; rating: number | null; recommendation: string | null }[]
}

export interface SelectionRecord {
  id: string
  application_id: string
  candidate_name: string
  job_title: string
  decision: 'approved' | 'rejected'
  justification: string
  created_at: string
  has_offer: boolean
}

export interface OfferTemplate {
  id: string
  name: string
  version: number
  body: string
  employment_conditions: string
  is_approved: boolean
  created_at: string
}

export interface DefaultTemplateBody {
  body: string
  placeholders: string[]
}

/** Agent 21 (RecruitmentCommunicationAgent) output plus warnings, as returned by the HR endpoints. */
export interface Agent21Output {
  event: string
  offer_id: string
  offer_status: string
  email_id: string | null
  email_status: string | null
  detail: Record<string, unknown>
  warnings: string[]
  workflow_id: string
}

export interface GeneratedOffer extends Offer {
  agent: Agent21Output
}

export interface EmailRecord {
  id: string
  offer_id: string
  to_email: string
  subject: string
  status: string
  provider: string
  attempts: number
  sent_at: string | null
  created_at: string
  log: { event: string; detail: string | null; at: string }[]
}

export interface EmailStatusSummary {
  backend: string
  counts: Counts
}

/** Staff status moves allowed by backend/app/services/applications.py STAFF_TRANSITIONS. */
export const STAFF_TRANSITIONS: Record<string, string[]> = {
  applied: ['under_review', 'shortlisted', 'rejected'],
  under_review: ['shortlisted', 'rejected', 'interview'],
  shortlisted: ['interview', 'rejected', 'under_review'],
  interview: ['shortlisted', 'rejected'],
}

/** Application statuses shown to staff (SAVED is never listed by /recruiter/applications). */
export const STAFF_PIPELINE_ORDER = [
  'applied', 'under_review', 'shortlisted', 'interview', 'offered', 'offer_accepted', 'offer_declined', 'rejected', 'withdrawn',
] as const

export const OFFER_STATUSES = ['draft', 'authorized', 'sent', 'send_failed', 'accepted', 'declined', 'withdrawn', 'expired'] as const

export function label(s: string): string {
  return s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

/** Format a date-only value (YYYY-MM-DD) without shifting it across time zones. */
export function formatDay(value: string | null | undefined): string {
  if (!value) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString()
}

/** Route for one application's details, depending on who is looking. */
export function applicationPath(role: string | undefined, applicationId: string): string {
  return role === 'hr' ? `/hr/candidates/${applicationId}` : `/recruiter/applications/${applicationId}`
}
