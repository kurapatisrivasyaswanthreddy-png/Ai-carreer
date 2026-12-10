/** Shapes returned by admin, agent and training endpoints (backend/app/api/routes/{admin,agents,training}.py). */
import type { UserRole } from './auth'

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export type Counts = Record<string, number>

export interface AdminAnalytics {
  role: 'admin'
  users_by_role: Counts
  jobs: Counts
  jobs_by_verification: Counts
  applications: Counts
  resumes_analyzed: number
  workflows: Counts
  emails: Counts
  signups_last_30_days: { date: string; count: number }[]
}

export interface AdminUserRow {
  id: string
  email: string
  full_name: string
  role: UserRole
  is_active: boolean
  created_at: string
  last_login_at: string | null
  company_id: string | null
}

export interface Company {
  id: string
  name: string
  is_verified: boolean
  industry: string | null
  location: string | null
  created_at: string
}

export interface FairnessFinding {
  category: string
  match: string
  context: string
}

export interface ModerationJob {
  id: string
  title: string
  company_name: string
  location: string | null
  is_remote: boolean
  source: string
  source_url: string | null
  verification_status: 'verified' | 'unverified' | 'flagged'
  status: string
  published_at: string | null
  description_preview?: string
  fairness_findings: FairnessFinding[]
}

export interface ImportReport {
  source: string
  fetched: number
  created: number
  skipped_duplicates: number
  skipped_existing: number
  job_ids: string[]
}

export interface SecurityLog {
  id: string
  user_id: string | null
  action: string
  ip_address: string | null
  details: Json
  at: string
}

export type AgentStage = 'departmental' | 'validation' | 'specialist' | 'chief' | 'communication'

export interface AgentRow {
  id: string
  number: number
  name: string
  stage: AgentStage
  description: string
  responsibilities: string[]
  knowledge_domains: string[]
  tools: string[]
  requires_ml_model: boolean
  timeout_seconds: number
  max_attempts: number
  status: string
  status_reason: string | null
  instruction_path: string | null
  instruction_sha256: string | null
  executions: number
  success_rate: number | null
  avg_duration_ms: number | null
}

export interface AgentSchema extends Omit<AgentRow, 'status' | 'status_reason' | 'instruction_path' | 'instruction_sha256' | 'executions' | 'success_rate' | 'avg_duration_ms'> {
  input_schema: Json
  output_schema: Json
}

export interface AgentMetrics {
  window_days: number
  agents: { agent_id: string; executions: number; success_rate: number | null; avg_duration_ms: number; p95_duration_ms: number; avg_confidence: number }[]
  daily: { date: string; executions: number; failures: number }[]
  workflows: Counts
}

export interface AgentErrorRow {
  id: string
  agent_id: string
  error_type: string
  message: string
  retryable: boolean
  at: string
}

export interface WorkflowSummary {
  id: string
  workflow_type: string
  status: string
  routed_agents: string[]
  correction_rounds: number
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface WorkflowFindingRow {
  target_agent_id?: string | null
  severity?: string
  code?: string
  message?: string
  validator?: string
  correction?: string | null
}

export interface WorkflowReport {
  workflow_type?: string
  routed_agents?: string[]
  sections?: Record<string, Json>
  failed_or_rejected?: Record<string, string>
  validation_summary?: { findings: WorkflowFindingRow[]; correction_rounds: number }
  human_review_reason?: WorkflowFindingRow[]
  generated_at?: string
  error?: string
  denied?: WorkflowFindingRow[]
}

export interface WorkflowDetail extends WorkflowSummary {
  report: WorkflowReport | null
  messages?: { sender: string; recipient: string; type: string; payload: Json; at: string }[]
  validations?: { validator: string; target: string | null; passed: boolean; severity: string; findings: Json }[]
}

export interface WorkflowType {
  workflow_type: string
  stages: string[][]
}

export interface TrainingDashboard {
  total_agents: number
  configured_agents: number
  knowledge_indexed_agents: number
  status_counts: Counts
  training_jobs: number
  training_jobs_by_status: Counts
  failed_training_jobs: number
  trained_models: number
  deployed_models: number
  model_versions: number
  dataset_versions: number
  evaluations_passed: number
  evaluations_failed: number
  knowledge_documents: number
  agents: { id: string; number: number; name: string; stage: string; status: string; reason: string | null }[]
}

export interface DriftReport {
  status: string
  drift_detected: boolean
  samples?: number
  required?: number
  psi?: number
  threshold?: number
  [key: string]: Json | undefined
}

export interface TrainingRunRow {
  id: string
  status: string
  started_at: string
  finished_at: string | null
  train_metrics: Record<string, number | null>
  validation_metrics: Record<string, number | null>
  log: Json
}

export interface TrainingJobRow {
  id: string
  agent_id: string
  model_name: string
  dataset_version_id: string
  algorithm: string
  params: Record<string, number>
  status: string
  error: string | null
  created_at: string
  runs: TrainingRunRow[]
}

export interface DatasetVersionRow {
  dataset_id: string
  name: string
  version_id: string
  version: number | string
  record_count: number
  duplicate_count: number
  split_counts: Record<string, number> | null
  split_strategy: string | null
  sha256: string | null
  validation_report: Json
  created_at: string
}

export interface DatasetRow {
  id: string
  name: string
  description: string | null
  source: string
  license: string | null
  license_verified: boolean
  responsible_agent_id: string | null
  task_type: string | null
  is_synthetic: boolean
  contains_personal_data: boolean
  privacy_status: string
  quality_status: string
  collection_date: string
  versions: DatasetVersionRow[]
}

export interface ModelRow {
  id: string
  model_name: string
  version: number | string
  agent_id: string | null
  dataset_version_id: string | null
  algorithm: string | null
  params: Record<string, Json> | null
  artifact_path: string | null
  artifact_sha256: string | null
  test_macro_f1: number | null
  validation_macro_f1: number | null
  evaluation_passed: boolean | null
  approval_status: string
  deployment_status: string
  rollback_version: number | string | null
  deployed_at: string | null
  created_at: string
}

export interface ModelEvaluationRow {
  id: string
  model: string
  version: number | string
  split: string
  passed: boolean
  thresholds: Record<string, number>
  metrics: {
    accuracy?: number | null
    macro_precision?: number | null
    macro_recall?: number | null
    macro_f1?: number | null
    n?: number | null
    per_label?: Record<string, Record<string, number>> | null
  }
  baseline_metrics: { accuracy?: number | null; macro_f1?: number | null }
  created_at: string
}

export interface BenchmarkRow {
  id: string
  agent_id: string
  suite: string
  suite_version: string | number
  passed: boolean
  case_count: number
  metrics: Record<string, Json>
  thresholds: Record<string, number>
  details: Record<string, Json> | null
  created_at: string
}

export interface Evaluations {
  model_evaluations: ModelEvaluationRow[]
  benchmarks: BenchmarkRow[]
}

export interface KnowledgeDoc {
  id: string
  domain: string
  title: string
  source_path: string
  license: string | null
  version: number
  is_current: boolean
  chunk_count: number
  allowed_agents: string[]
  embedding_model: string | null
  updated_at: string
}

export interface FeedbackRow {
  id: string
  agent_id: string
  task_id: string | null
  submitter_role: string
  category: string | null
  comment: string | null
  original_output: Json
  corrected_output: Json
  review_status: string
  use_for_training: boolean
  created_at: string
}
