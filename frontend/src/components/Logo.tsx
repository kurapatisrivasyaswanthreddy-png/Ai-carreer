import { Sparkles } from 'lucide-react'
import { Link } from 'react-router'

export function Logo({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`flex items-center gap-2 font-semibold text-slate-900 ${className}`}>
      <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
        <Sparkles className="size-4" aria-hidden />
      </span>
      <span>AI Career Intelligence</span>
    </Link>
  )
}
