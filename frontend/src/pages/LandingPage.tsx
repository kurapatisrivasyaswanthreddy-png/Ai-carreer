import {
  BarChart3,
  BookOpenCheck,
  BrainCircuit,
  Briefcase,
  FileSearch,
  GitCompareArrows,
  MessagesSquare,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react'
import { Link } from 'react-router'

const FEATURES = [
  { icon: FileSearch, title: 'Resume intelligence', text: 'Parse PDF and DOCX resumes, extract skills, education and experience, and get an explainable quality score.' },
  { icon: GitCompareArrows, title: 'Semantic job matching', text: 'Sentence-embedding similarity, skill coverage and experience relevance combined into a score with every component shown.' },
  { icon: Target, title: 'Skill gap analysis', text: 'See matching, partial and missing skills for a role, ranked by priority, with learning recommendations.' },
  { icon: BookOpenCheck, title: 'Learning roadmaps', text: 'Week-by-week plans with objectives, projects and resources that adapt as you make progress.' },
  { icon: MessagesSquare, title: 'Interview preparation', text: 'Resume-specific technical and HR questions with rubric-based feedback on your answers.' },
  { icon: BarChart3, title: 'Career analytics', text: 'Track readiness, applications and skill growth. Every metric comes from your own stored data.' },
]

const AGENT_GROUPS = [
  { count: 10, name: 'Departmental agents', text: 'Resume, jobs, matching, skill gaps, careers, learning, interviews, applications, recruiting and analytics.' },
  { count: 5, name: 'Validation agents', text: 'Evidence, consistency, fairness, privacy and quality checks on every output before you see it.' },
  { count: 4, name: 'Specialist agents', text: 'Market trends, salary benchmarks, certifications and personal mentoring.' },
  { count: 2, name: 'Orchestration and communication', text: 'A chief orchestrator that routes and validates work, and an offer agent that acts only on HR approval.' },
]

const STEPS = [
  { icon: FileSearch, title: 'Upload your resume', text: 'Your resume is analysed and you can correct anything the parser got wrong.' },
  { icon: Briefcase, title: 'Discover and match', text: 'Verified job listings are ranked against your profile with transparent scores.' },
  { icon: BrainCircuit, title: 'Close the gaps', text: 'Follow a personalised roadmap and practise interviews for the roles you want.' },
  { icon: Users, title: 'Apply and get hired', text: 'Recruiters review applications; HR makes the final, human decision and sends offers.' },
]

export function LandingPage() {
  return (
    <>
      <section className="relative overflow-hidden bg-gradient-to-b from-indigo-50 to-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-medium text-indigo-700">
            <ShieldCheck className="size-3.5" aria-hidden /> Explainable AI, human hiring decisions
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-6xl">
            Understand your skills. Discover your opportunities. Build your career.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-slate-600">
            A multi-agent career intelligence platform for job seekers, recruiters and HR teams. It analyses resumes,
            matches candidates to roles, plans learning and supports recruitment, and it shows the evidence behind
            every score.
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link to="/register" className="rounded-lg bg-indigo-600 px-6 py-3 font-medium text-white shadow-sm hover:bg-indigo-700">
              Create a free account
            </Link>
            <Link to="/register?role=recruiter" className="rounded-lg border border-slate-300 bg-white px-6 py-3 font-medium text-slate-800 hover:bg-slate-100">
              I'm hiring
            </Link>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight">What the platform does</h2>
        <p className="mt-3 max-w-2xl text-slate-600">
          Scores are guidance, not predictions. A compatibility score never claims to be the probability of being hired.
        </p>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <Icon className="size-6 text-indigo-600" aria-hidden />
              <h3 className="mt-4 font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="agents" className="scroll-mt-20 border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight">21 specialised agents, one orchestrator</h2>
          <p className="mt-3 max-w-2xl text-slate-600">
            Each agent has its own instructions, schemas, knowledge sources and evaluation benchmarks. Only the agents a
            request needs are activated, and validation agents check their work.
          </p>
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {AGENT_GROUPS.map((g) => (
              <div key={g.name} className="flex gap-4 rounded-xl border border-slate-200 p-6">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xl font-bold text-indigo-700">
                  {g.count}
                </span>
                <div>
                  <h3 className="font-semibold">{g.name}</h3>
                  <p className="mt-1 text-sm text-slate-600">{g.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight">How it works</h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-indigo-600">Step {i + 1}</span>
                <Icon className="size-5 text-slate-400" aria-hidden />
              </div>
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
