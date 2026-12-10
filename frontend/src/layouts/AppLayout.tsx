import {
  Activity, BarChart3, Bell, Bot, Brain, Briefcase, Building2, CalendarClock, ClipboardCheck, Database, FileCheck2, FileSearch, FileText, Gauge,
  GitCompareArrows, GraduationCap, KanbanSquare, LayoutDashboard, LibraryBig, LogOut, Mail, Menu, MessageSquare, MessagesSquare, Route, Settings,
  ShieldAlert, ShieldCheck, Target, TrendingUp, User as UserIcon, Users, Workflow, X,
} from 'lucide-react'
import { useEffect, useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { Logo } from '../components/Logo'
import { cx } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { api } from '../services/api'
import type { UserRole } from '../types/auth'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
}

export const NAV: Record<UserRole, { section: string; items: NavItem[] }[]> = {
  candidate: [
    { section: 'Overview', items: [{ to: '/candidate', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      section: 'Career intelligence',
      items: [
        { to: '/candidate/resume', label: 'Resume analyzer', icon: FileSearch },
        { to: '/candidate/jobs', label: 'Job discovery', icon: Briefcase },
        { to: '/candidate/matching', label: 'Job matching', icon: GitCompareArrows },
        { to: '/candidate/skills', label: 'Skill gaps', icon: Target },
        { to: '/candidate/career', label: 'Career paths', icon: TrendingUp },
        { to: '/candidate/roadmap', label: 'Learning roadmap', icon: Route },
        { to: '/candidate/interview', label: 'Interview prep', icon: MessagesSquare },
        { to: '/candidate/assistant', label: 'Career assistant', icon: Bot },
      ],
    },
    {
      section: 'Applications',
      items: [
        { to: '/candidate/applications', label: 'Application tracker', icon: KanbanSquare },
        { to: '/candidate/offers', label: 'Offers', icon: FileCheck2 },
      ],
    },
    { section: 'Account', items: [{ to: '/candidate/profile', label: 'Profile', icon: UserIcon }, { to: '/settings', label: 'Settings', icon: Settings }] },
  ],
  recruiter: [
    { section: 'Overview', items: [{ to: '/recruiter', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      section: 'Recruiting',
      items: [
        { to: '/recruiter/company', label: 'Company profile', icon: Building2 },
        { to: '/recruiter/jobs', label: 'Job management', icon: Briefcase },
        { to: '/recruiter/applicants', label: 'Applicants', icon: Users },
        { to: '/recruiter/interviews', label: 'Interviews', icon: CalendarClock },
        { to: '/recruiter/pipeline', label: 'Pipeline', icon: KanbanSquare },
      ],
    },
    { section: 'Account', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
  ],
  hr: [
    { section: 'Overview', items: [{ to: '/hr', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      section: 'Hiring decisions',
      items: [
        { to: '/hr/candidates', label: 'Candidate review', icon: Users },
        { to: '/hr/shortlisted', label: 'Shortlisted', icon: ClipboardCheck },
        { to: '/hr/interviews', label: 'Interview evaluation', icon: CalendarClock },
        { to: '/hr/selections', label: 'Selection approval', icon: ShieldCheck },
      ],
    },
    {
      section: 'Offers',
      items: [
        { to: '/hr/offers/new', label: 'Offer generation', icon: FileText },
        { to: '/hr/offers', label: 'Offer authorization', icon: FileCheck2 },
        { to: '/hr/emails', label: 'Email history', icon: Mail },
        { to: '/hr/responses', label: 'Offer responses', icon: MessageSquare },
        { to: '/hr/analytics', label: 'Recruitment analytics', icon: BarChart3 },
      ],
    },
    { section: 'Company', items: [{ to: '/recruiter/jobs', label: 'Jobs', icon: Briefcase }, { to: '/settings', label: 'Settings', icon: Settings }] },
  ],
  admin: [
    { section: 'Overview', items: [{ to: '/admin', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      section: 'Platform',
      items: [
        { to: '/admin/users', label: 'Users', icon: Users },
        { to: '/admin/jobs', label: 'Job moderation', icon: ShieldAlert },
        { to: '/admin/security', label: 'Security logs', icon: ShieldCheck },
      ],
    },
    {
      section: 'AI agents',
      items: [
        { to: '/admin/agents', label: 'Agent monitoring', icon: Activity },
        { to: '/admin/workflows', label: 'Workflows', icon: Workflow },
        { to: '/admin/training', label: 'Training dashboard', icon: Gauge },
        { to: '/admin/datasets', label: 'Datasets', icon: Database },
        { to: '/admin/models', label: 'Model registry', icon: Brain },
        { to: '/admin/benchmarks', label: 'Benchmarks', icon: GraduationCap },
        { to: '/admin/knowledge', label: 'Knowledge bases', icon: LibraryBig },
        { to: '/admin/feedback', label: 'Feedback review', icon: MessageSquare },
      ],
    },
    { section: 'Account', items: [{ to: '/settings', label: 'Settings', icon: Settings }] },
  ],
}

const ROLE_LABEL: Record<UserRole, string> = { candidate: 'Candidate', recruiter: 'Recruiter', hr: 'HR Administrator', admin: 'Platform Administrator' }

export function homeFor(role: UserRole): string {
  return { candidate: '/candidate', recruiter: '/recruiter', hr: '/hr', admin: '/admin' }[role]
}

function Sidebar({ role, onNavigate }: { role: UserRole; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-5 px-3 py-4" aria-label="Main">
      {NAV[role].map((group) => (
        <div key={group.section}>
          <p className="px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{group.section}</p>
          <ul className="mt-1 space-y-0.5">
            {group.items.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={to.split('/').length <= 2 || to === '/hr/offers'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cx('flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm', isActive ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-700 hover:bg-slate-100')
                  }
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function NotificationBell() {
  const [unread, setUnread] = useState(0)
  const location = useLocation()
  useEffect(() => {
    api.get<{ unread: number }>('/notifications?limit=1').then((r) => setUnread(r.data.unread)).catch(() => undefined)
  }, [location.pathname])
  return (
    <NavLink to="/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications (${unread} unread)`}>
      <Bell className="size-5" />
      {unread > 0 && <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
    </NavLink>
  )
}

export function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  if (!user) return null

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="flex h-16 items-center border-b border-slate-200 px-4">
          <Logo />
        </div>
        <Sidebar role={user.role} />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <Logo />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded p-1 hover:bg-slate-100">
                <X className="size-5" />
              </button>
            </div>
            <Sidebar role={user.role} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button type="button" className="rounded p-2 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <div className="hidden text-sm text-slate-500 lg:block">{ROLE_LABEL[user.role]} workspace</div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <div className="hidden text-right text-sm sm:block">
              <p className="font-medium text-slate-900">{user.full_name}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout()
                navigate('/', { replace: true })
              }}
              className="flex items-center gap-1 rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-100"
            >
              <LogOut className="size-4" aria-hidden /> <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
