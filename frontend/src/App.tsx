import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Spinner } from './components/ui'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './hooks/useAuth'
import { AppLayout, homeFor } from './layouts/AppLayout'
import { PublicLayout } from './layouts/PublicLayout'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { RegisterPage } from './pages/RegisterPage'

// Public extras
const AboutPage = lazy(() => import('./pages/public/AboutPage'))
const FeaturesPage = lazy(() => import('./pages/public/FeaturesPage'))
const ForgotPasswordPage = lazy(() => import('./pages/public/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/public/ResetPasswordPage'))

// Shared (any signed-in role)
const SettingsPage = lazy(() => import('./pages/shared/SettingsPage'))
const NotificationsPage = lazy(() => import('./pages/shared/NotificationsPage'))

// Candidate
const CandidateDashboard = lazy(() => import('./pages/candidate/CandidateDashboard'))
const ResumeAnalyzerPage = lazy(() => import('./pages/candidate/ResumeAnalyzerPage'))
const ResumeResultsPage = lazy(() => import('./pages/candidate/ResumeResultsPage'))
const JobDiscoveryPage = lazy(() => import('./pages/candidate/JobDiscoveryPage'))
const JobDetailsPage = lazy(() => import('./pages/candidate/JobDetailsPage'))
const JobMatchingPage = lazy(() => import('./pages/candidate/JobMatchingPage'))
const SkillGapPage = lazy(() => import('./pages/candidate/SkillGapPage'))
const CareerPage = lazy(() => import('./pages/candidate/CareerPage'))
const RoadmapPage = lazy(() => import('./pages/candidate/RoadmapPage'))
const InterviewPage = lazy(() => import('./pages/candidate/InterviewPage'))
const InterviewResultsPage = lazy(() => import('./pages/candidate/InterviewResultsPage'))
const ApplicationTrackerPage = lazy(() => import('./pages/candidate/ApplicationTrackerPage'))
const OffersPage = lazy(() => import('./pages/candidate/OffersPage'))
const OfferViewerPage = lazy(() => import('./pages/candidate/OfferViewerPage'))
const AssistantPage = lazy(() => import('./pages/candidate/AssistantPage'))
const ProfilePage = lazy(() => import('./pages/candidate/ProfilePage'))

// Recruiter
const RecruiterDashboard = lazy(() => import('./pages/recruiter/RecruiterDashboard'))
const CompanyPage = lazy(() => import('./pages/recruiter/CompanyPage'))
const JobManagementPage = lazy(() => import('./pages/recruiter/JobManagementPage'))
const ApplicantsPage = lazy(() => import('./pages/recruiter/ApplicantsPage'))
const CandidateDetailsPage = lazy(() => import('./pages/recruiter/CandidateDetailsPage'))
const InterviewManagementPage = lazy(() => import('./pages/recruiter/InterviewManagementPage'))
const PipelinePage = lazy(() => import('./pages/recruiter/PipelinePage'))

// HR
const HRDashboard = lazy(() => import('./pages/hr/HRDashboard'))
const ShortlistedPage = lazy(() => import('./pages/hr/ShortlistedPage'))
const SelectionApprovalPage = lazy(() => import('./pages/hr/SelectionApprovalPage'))
const OfferGenerationPage = lazy(() => import('./pages/hr/OfferGenerationPage'))
const OfferAuthorizationPage = lazy(() => import('./pages/hr/OfferAuthorizationPage'))
const HROfferDetailPage = lazy(() => import('./pages/hr/HROfferDetailPage'))
const EmailHistoryPage = lazy(() => import('./pages/hr/EmailHistoryPage'))
const OfferResponsesPage = lazy(() => import('./pages/hr/OfferResponsesPage'))
const RecruitmentAnalyticsPage = lazy(() => import('./pages/hr/RecruitmentAnalyticsPage'))

// Admin
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'))
const UserManagementPage = lazy(() => import('./pages/admin/UserManagementPage'))
const JobModerationPage = lazy(() => import('./pages/admin/JobModerationPage'))
const SecurityLogsPage = lazy(() => import('./pages/admin/SecurityLogsPage'))
const AgentMonitoringPage = lazy(() => import('./pages/admin/AgentMonitoringPage'))
const WorkflowMonitoringPage = lazy(() => import('./pages/admin/WorkflowMonitoringPage'))
const TrainingDashboardPage = lazy(() => import('./pages/admin/TrainingDashboardPage'))
const DatasetsPage = lazy(() => import('./pages/admin/DatasetsPage'))
const ModelRegistryPage = lazy(() => import('./pages/admin/ModelRegistryPage'))
const BenchmarksPage = lazy(() => import('./pages/admin/BenchmarksPage'))
const KnowledgePage = lazy(() => import('./pages/admin/KnowledgePage'))
const FeedbackPage = lazy(() => import('./pages/admin/FeedbackPage'))

/** Logged-in users visiting /login or /register go straight to their home. */
function GuestOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return user ? <Navigate to={homeFor(user.role)} replace /> : <>{children}</>
}

function RoleHome() {
  const { user } = useAuth()
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />
}

const S = ({ children }: { children: ReactNode }) => <Suspense fallback={<Spinner />}>{children}</Suspense>

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="about" element={<S><AboutPage /></S>} />
        <Route path="features" element={<S><FeaturesPage /></S>} />
        <Route path="login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route path="forgot-password" element={<S><ForgotPasswordPage /></S>} />
        <Route path="reset-password" element={<S><ResetPasswordPage /></S>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route path="dashboard" element={<RoleHome />} />
        <Route path="settings" element={<S><SettingsPage /></S>} />
        <Route path="notifications" element={<S><NotificationsPage /></S>} />
      </Route>

      <Route path="candidate" element={<ProtectedRoute roles={['candidate']}><AppLayout /></ProtectedRoute>}>
        <Route index element={<S><CandidateDashboard /></S>} />
        <Route path="resume" element={<S><ResumeAnalyzerPage /></S>} />
        <Route path="resume/:resumeId" element={<S><ResumeResultsPage /></S>} />
        <Route path="jobs" element={<S><JobDiscoveryPage /></S>} />
        <Route path="jobs/:jobId" element={<S><JobDetailsPage /></S>} />
        <Route path="matching" element={<S><JobMatchingPage /></S>} />
        <Route path="skills" element={<S><SkillGapPage /></S>} />
        <Route path="career" element={<S><CareerPage /></S>} />
        <Route path="roadmap" element={<S><RoadmapPage /></S>} />
        <Route path="interview" element={<S><InterviewPage /></S>} />
        <Route path="interview/:sessionId" element={<S><InterviewResultsPage /></S>} />
        <Route path="applications" element={<S><ApplicationTrackerPage /></S>} />
        <Route path="offers" element={<S><OffersPage /></S>} />
        <Route path="offers/:offerId" element={<S><OfferViewerPage /></S>} />
        <Route path="assistant" element={<S><AssistantPage /></S>} />
        <Route path="profile" element={<S><ProfilePage /></S>} />
      </Route>

      <Route path="recruiter" element={<ProtectedRoute roles={['recruiter', 'hr']}><AppLayout /></ProtectedRoute>}>
        <Route index element={<S><RecruiterDashboard /></S>} />
        <Route path="company" element={<S><CompanyPage /></S>} />
        <Route path="jobs" element={<S><JobManagementPage /></S>} />
        <Route path="applicants" element={<S><ApplicantsPage /></S>} />
        <Route path="applications/:applicationId" element={<S><CandidateDetailsPage /></S>} />
        <Route path="interviews" element={<S><InterviewManagementPage /></S>} />
        <Route path="pipeline" element={<S><PipelinePage /></S>} />
      </Route>

      <Route path="hr" element={<ProtectedRoute roles={['hr']}><AppLayout /></ProtectedRoute>}>
        <Route index element={<S><HRDashboard /></S>} />
        <Route path="candidates" element={<S><ApplicantsPage /></S>} />
        <Route path="candidates/:applicationId" element={<S><CandidateDetailsPage /></S>} />
        <Route path="shortlisted" element={<S><ShortlistedPage /></S>} />
        <Route path="interviews" element={<S><InterviewManagementPage /></S>} />
        <Route path="selections" element={<S><SelectionApprovalPage /></S>} />
        <Route path="offers/new" element={<S><OfferGenerationPage /></S>} />
        <Route path="offers" element={<S><OfferAuthorizationPage /></S>} />
        <Route path="offers/:offerId" element={<S><HROfferDetailPage /></S>} />
        <Route path="emails" element={<S><EmailHistoryPage /></S>} />
        <Route path="responses" element={<S><OfferResponsesPage /></S>} />
        <Route path="analytics" element={<S><RecruitmentAnalyticsPage /></S>} />
      </Route>

      <Route path="admin" element={<ProtectedRoute roles={['admin']}><AppLayout /></ProtectedRoute>}>
        <Route index element={<S><AdminDashboard /></S>} />
        <Route path="users" element={<S><UserManagementPage /></S>} />
        <Route path="jobs" element={<S><JobModerationPage /></S>} />
        <Route path="security" element={<S><SecurityLogsPage /></S>} />
        <Route path="agents" element={<S><AgentMonitoringPage /></S>} />
        <Route path="workflows" element={<S><WorkflowMonitoringPage /></S>} />
        <Route path="training" element={<S><TrainingDashboardPage /></S>} />
        <Route path="datasets" element={<S><DatasetsPage /></S>} />
        <Route path="models" element={<S><ModelRegistryPage /></S>} />
        <Route path="benchmarks" element={<S><BenchmarksPage /></S>} />
        <Route path="knowledge" element={<S><KnowledgePage /></S>} />
        <Route path="feedback" element={<S><FeedbackPage /></S>} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}
