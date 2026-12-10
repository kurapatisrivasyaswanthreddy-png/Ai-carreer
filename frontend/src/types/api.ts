/** Shapes returned by the backend. Kept in sync with backend/app/api (see docs/api/openapi.json). */

export interface Evidence {
  kind: 'db_record' | 'knowledge' | 'computation' | 'external'
  ref: string
  description: string
  detail: Record<string, unknown>
}

export interface ValidationFinding {
  target_agent_id: string | null
  severity: 'info' | 'warning' | 'error' | 'critical'
  code: string
  message: string
  validator?: string
}

export interface WorkflowMeta {
  id: string
  workflow_type: string
  status: string
  routed_agents: string[]
  correction_rounds: number
  created_at: string
  started_at: string | null
  finished_at: string | null
}

/** Response of every AI endpoint that runs through the Chief orchestrator. */
export interface AgentResponse<T> {
  result: T
  warnings: string[]
  evidence: Evidence[]
  confidence: number
  validation: ValidationFinding[]
  workflow: WorkflowMeta
}

export interface Job {
  id: string
  title: string
  company_name: string
  company_id: string | null
  location: string | null
  is_remote: boolean
  employment_type: string
  category: string | null
  experience_min: number
  experience_max: number | null
  salary_min: number | null
  salary_max: number | null
  salary_currency: string | null
  application_deadline: string | null
  application_url: string | null
  source: string
  source_url: string | null
  verification_status: 'verified' | 'unverified' | 'flagged'
  status: string
  published_at: string | null
  required_skills: string[]
  preferred_skills: string[]
  critical_skills: string[]
  description?: string
  description_preview?: string
  saved?: boolean
  applicant_count?: number
  match?: { final_score: number; explanation: MatchExplanation } | null
}

export interface MatchComponent {
  name: string
  value: number
  weight: number
  contribution: number
  reason: string
}

export interface MatchExplanation {
  formula: string
  components: MatchComponent[]
  skills: { matched: string[]; partial: { skill: string; via: string[] }[]; missing: string[]; note?: string }
  embedding_model: string
  disclaimer: string
}

export interface Match {
  job_id: string
  title: string
  company: string
  location?: string | null
  semantic_similarity: number
  skill_coverage: number
  experience_relevance: number
  final_score: number
  explanation: MatchExplanation
  rank?: number
}

export interface Application {
  id: string
  job_id: string
  candidate_id: string
  status: string
  applied_at: string | null
  created_at: string
  last_activity_at: string | null
  follow_up_at: string | null
  candidate_notes?: string | null
  recruiter_notes?: string | null
  cover_letter: string | null
  resume_version_id: string | null
  job?: { title: string; company_name: string; location: string | null; status: string }
  candidate_name?: string
  history?: { from: string | null; to: string; at: string; note: string | null }[]
}

export interface Offer {
  id: string
  application_id: string
  status: string
  designation: string
  salary_amount: number
  salary_currency: string
  salary_period: 'annual' | 'monthly'
  joining_date: string
  reporting_location: string
  response_deadline: string
  hr_contact_name: string
  hr_contact_email: string
  created_at: string
  authorized_at: string | null
  authorized_by_id: string | null
  sent_at: string | null
  has_pdf: boolean
  generated_by_agent: string
  letter_text?: string
  employment_conditions?: string | null
  company_name?: string | null
  candidate_name?: string
  job_title?: string
  response?: { decision: string; reason: string | null; at: string } | null
  emails?: { id: string; status: string; provider: string; attempts: number; sent_at: string | null }[]
}

export const APPLICATION_STATUSES = [
  'saved', 'applied', 'under_review', 'shortlisted', 'interview', 'offered', 'rejected', 'offer_accepted', 'offer_declined', 'withdrawn',
] as const
