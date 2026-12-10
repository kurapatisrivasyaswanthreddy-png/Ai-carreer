import { Outlet, Link } from 'react-router'
import { ApiStatus } from '../components/ApiStatus'
import { Logo } from '../components/Logo'
import { useAuth } from '../hooks/useAuth'

export function PublicLayout() {
  const { user } = useAuth()

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="hidden items-center gap-6 text-sm text-slate-600 md:flex">
            <a href="/#features" className="hover:text-slate-900">Features</a>
            <a href="/#agents" className="hover:text-slate-900">Agents</a>
            <a href="/#how" className="hover:text-slate-900">How it works</a>
          </div>
          <div className="flex items-center gap-3 text-sm">
            {user ? (
              <Link to="/dashboard" className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
                Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="font-medium text-slate-700 hover:text-slate-900">Log in</Link>
                <Link to="/register" className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">
                  Get started
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>AI Career Intelligence Platform</span>
          <ApiStatus />
        </div>
      </footer>
    </div>
  )
}
