/** Candidate-facing response shapes. Mirrors backend/app/api/routes/{resumes,jobs,career,profile,admin}.py and the agent output models. */
import type { AgentResponse, Application, Job, Match } from './api'

// ---- Resumes ----
export interface ResumeVersionMeta {
  id: string
  version: number
  original_filename: string
  size_bytes: number
  status: string
  quality_score: number | null
  created_at: string
}

export interface ResumeSummary {
  id: string
  title: string
  is_primary: boolean
  current_version: number
  created_at: string
  versions: ResumeVersionMeta[]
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
  email?: string | null
  phone?: string | null
  links?: string[] | null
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
  stats?: { word_count: number; bullet_count: number; quantified_bullets: number; action_verb_bullets: number }
}

export interface ScoreComponent {
  component: string
  weight: number
  earned: number
  reason: string
}

export interface ResumeScoring {
  score: number
  max_score: number
  components: ScoreComponent[]
  completeness: number
  missing_sections: string[]
  recommendations: string[]
  disclaimer: string
  embedding_model?: string
  analyzed_at?: string
}

export interface ResumeAnalysisResponse {
  resume_id: string
  version: ResumeVersionMeta
  parsed: ParsedResume
  analysis: ResumeScoring
  corrections: Record<string, unknown>
}

export interface ResumeAgentResult {
  resume_version_id: string
  parsed: ParsedResume
  score: number
  completeness: number
  components: ScoreComponent[]
  missing_sections: string[]
  recommendations: string[]
  guidance: Record<string, unknown>[]
  disclaimer: string
}

export interface UploadResponse {
  resume_id: string
  version: ResumeVersionMeta
  analysis?: AgentResponse<ResumeAgentResult>
}

export interface ResumeComparison {
  from_version: number
  to_version: number
  score_change: number
  scores: { from: number | null; to: number | null }
  skills_added: string[]
  skills_removed: string[]
  sections_added: string[]
  sections_removed: string[]
  word_count: { from: number | null; to: number | null }
}

// ---- Jobs ----
export interface JobList {
  total: number
  limit: number
  offset: number
  items: Job[]
}

export interface DiscoveredJob {
  job_id: string
  title: string
  company: string
  location: string | null
  is_remote: boolean
  source: string
  source_url: string | null
  verification_status: Job['verification_status']
  similarity: number | null
  deadline: string | null
  skills: string[]
  flags: string[]
}

export interface DiscoveryResult {
  jobs: DiscoveredJob[]
  expired_closed: number
  total_open: number
  strategy: string
}

export interface MatchResult {
  matches: Match[]
  formula: string
  embedding_model: string
  disclaimer: string
}

export type StoredMatch = Match & { updated_at: string }

// ---- Skills & career ----
export interface CareerPathInfo {
  name: string
  summary: string
  core: string[]
  supporting: string[]
  progression: string[]
}

export interface SkillRef {
  id: string
  name: string
  category: string
  aliases: string[]
  learning_hours: number | null
}

export interface GapRow {
  skill: string
  category: string
  importance: 'required' | 'preferred'
  is_critical: boolean
  status: 'matching' | 'partial' | 'missing'
  related_skills_held: string[]
  estimated_hours: number
  priority: 'critical' | 'high' | 'medium' | 'low' | 'none'
}

export interface GapResult {
  target: { type: 'job' | 'career_path'; id?: string; name: string }
  candidate_skill_count?: number
  matching: string[]
  partial: string[]
  missing: string[]
  critical_missing: string[]
  required_coverage: number | null
  preferred_coverage: number | null
  overall_coverage: number | null
  total_learning_hours: number
  prioritised_gaps: GapRow[]
  skills: GapRow[]
}

export interface CareerRec {
  career_path: string
  fit_score: number
  summary: string
  reasons: string[]
  matched_skills: string[]
  missing_skills: string[]
  progression: string[]
  details: {
    core_coverage: number
    supporting_coverage: number
    semantic_similarity: number
    formula: string
    onet_reference: string
    embedding_model: string
  }
}

export interface CertRec {
  name: string
  provider: string
  official_url: string
  skills: string[]
  level: string
  recommended_experience: string
  career_paths: string[]
  matching_skills: string[]
  already_held: boolean
  relevance: number
}

export interface MarketReport {
  window_days: number
  jobs_analyzed: number
  top_skills: { skill: string; category: string; job_count: number; share: number }[]
  emerging_skills: { skill: string; recent_share: number; previous_share: number }[]
  top_titles: { title: string; count: number }[]
  source: string
}

export interface SalaryRow {
  currency: string
  sample_size: number
  estimate?: null
  reason?: string
  median?: number
  p25?: number
  p75?: number
  min?: number
  max?: number
  confidence?: 'low' | 'moderate'
}

export interface SalaryReport {
  filters: Record<string, unknown>
  results: SalaryRow[]
  method: string
  disclaimer: string
}

// ---- Roadmap ----
export interface RoadmapTask {
  id: string
  title: string
  task_type: string
  estimated_hours: number
  is_completed: boolean
  completed_at: string | null
  notes: string | null
  resource: { title: string; url: string; provider: string | null } | null
}

export interface RoadmapModule {
  id: string
  week: number
  title: string
  objectives: string[]
  prerequisites: string[]
  project: string | null
  study_hours: number
  tasks: RoadmapTask[]
}

export interface RoadmapProgress {
  tasks_total: number
  tasks_completed: number
  hours_total: number
  hours_completed: number
  percent: number
}

export interface Roadmap {
  id: string
  target_role: string
  weekly_hours: number
  total_weeks: number
  status: string
  created_at: string
  rationale: Record<string, unknown> | null
  progress: RoadmapProgress
  modules: RoadmapModule[]
}

// ---- Interview ----
export interface AnswerFeedback {
  technical_accuracy: number
  relevance: number
  clarity: number
  completeness: number
  problem_solving: number
  overall: number
  covered_points: string[]
  missed_points: string[]
  suggestions: string[]
  evaluator_version: string
}

export interface InterviewQuestion {
  id: string
  position: number
  category: string
  skill: string | null
  difficulty: string
  question: string
  source: string
  answer: string | null
  feedback: AnswerFeedback | null
}

export interface InterviewSession {
  id: string
  target_role: string
  job_id: string | null
  status: string
  overall_score: number | null
  summary: { answered: number; total: number; by_category: Record<string, number>; focus_areas: string[] } | null
  created_at: string
  questions: InterviewQuestion[]
}

export type EvaluateResponse = AnswerFeedback & { question_id: string; session_status: string; session_score: number | null }

// ---- Applications ----
export interface ApplicationList {
  items: Application[]
  pipeline: Record<string, number>
  reminders: { follow_ups_due: string[]; inactive_30_days: string[] }
}

export interface TrackingInsights {
  pipeline: Record<string, number>
  total: number
  response_rate: number | null
  follow_ups_due: string[]
  inactive_30_days: string[]
  upcoming_interviews: number
}

// ---- Assistant ----
export interface MentorResult {
  answer: string
  next_steps: string[]
  goals: string[]
  sources: { title: string; heading: string | null; path: string; version: string; excerpt: string }[]
  generated_by: string
}

// ---- Profile ----
export interface Profile {
  id: string
  email: string
  full_name: string
  role: string
  headline?: string | null
  phone?: string | null
  location?: string | null
  years_experience?: number | null
  education_level?: string | null
  target_roles?: string[] | null
  career_goals?: string | null
  weekly_study_hours?: number | null
  linkedin_url?: string | null
  github_url?: string | null
  skills?: string[]
}

// ---- Dashboard ----
export interface Readiness {
  score: number
  components: { name: string; value: number; weight: number; contribution: number }[]
  missing_inputs: string[]
  computed_at: string
  disclaimer: string
}

export interface CandidateDashboardData {
  role: 'candidate'
  readiness: Readiness
  resume_scores: { version: number; score: number; at: string }[]
  top_matches: { score: number; title: string; company: string; job_id: string }[]
  skill_count: number
  career_recommendations: { career_path: string; fit_score: number }[]
  learning: (RoadmapProgress & { target_role: string }) | null
  interview_scores: { at: string; score: number }[]
  applications: Record<string, number>
}
