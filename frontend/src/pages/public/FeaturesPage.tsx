import { BarChart3, Briefcase, CheckCircle2, ClipboardCheck, FileSearch, GitCompareArrows, Mail, MessagesSquare, Target, Users } from 'lucide-react'
import { Link } from 'react-router'

const BY_ROLE = [
  {
    role: 'For candidates',
    icon: FileSearch,
    items: [
      'Resume parsing for PDF and DOCX with an explainable quality score you can correct',
      'Job discovery across verified listings, including real postings imported from public job boards',
      'Semantic matching with every score component shown',
      'Skill gap analysis with prioritised learning recommendations',
      'Career path suggestions and week-by-week learning roadmaps',
      'Interview practice with rubric-based feedback',
      'Application tracking and offer review',
    ],
  },
  {
    role: 'For recruiters',
    icon: Briefcase,
    items: [
      'Company profile and job listing management, with fairness checks on job text',
      'Applicant review with transparent match scores and evidence',
      'Interview scheduling and a pipeline view of every application',
    ],
  },
  {
    role: 'For HR',
    icon: Users,
    items: [
      'Shortlist review and selection approval',
      'Offer generation, authorisation and sending, always initiated by a person',
      'Email history, offer responses and recruitment analytics',
    ],
  },
]

const STAGES = [
  { icon: GitCompareArrows, name: 'Departmental agents', count: 10, agents: ['Resume intelligence', 'Job discovery', 'Semantic job matching', 'Skill gap intelligence', 'Career path recommendation', 'Learning roadmap', 'Interview intelligence', 'Application tracking', 'Recruiter and HR intelligence', 'Career analytics'] },
  { icon: ClipboardCheck, name: 'Validation agents', count: 5, agents: ['Evidence verification', 'Consistency and cross-validation', 'Bias and fairness', 'Privacy and security', 'Quality assurance'] },
  { icon: Target, name: 'Specialist agents', count: 4, agents: ['Career market intelligence', 'Salary intelligence', 'Certification intelligence', 'Career mentor'] },
  { icon: BarChart3, name: 'Chief orchestrator', count: 1, agents: ['Chief career intelligence agent: routes each request, runs validation, requests corrections and composes the final report'] },
  { icon: Mail, name: 'Communication', count: 1, agents: ['Recruitment communication and offer management: sends offers only after HR authorisation'] },
]

export default function FeaturesPage() {
  return (
    <>
      <section className="bg-gradient-to-b from-indigo-50 to-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">Features</h1>
          <p className="mt-6 text-lg text-slate-600">
            What the platform does for each role, and the 21 agents in five stages that do the work. Each agent has a written instruction
            file, a defined input and output schema, and only the knowledge it is allowed to use.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-3">
          {BY_ROLE.map(({ role, icon: Icon, items }) => (
            <article key={role} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <Icon className="size-6 text-indigo-600" aria-hidden />
              <h2 className="mt-4 text-lg font-semibold">{role}</h2>
              <ul className="mt-3 space-y-2">
                {items.map((t) => (
                  <li key={t} className="flex gap-2 text-sm text-slate-600">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight">21 agents in five stages</h2>
          <p className="mt-3 max-w-3xl text-slate-600">
            Departmental and specialist agents produce results. Validation agents check them. The chief orchestrator decides which agents run,
            sends corrections back when a check fails, and holds output for human review when a fairness or privacy finding is critical.
          </p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {STAGES.map(({ icon: Icon, name, count, agents }) => (
              <article key={name} className="rounded-xl border border-slate-200 p-6">
                <div className="flex items-center gap-3">
                  <Icon className="size-6 text-indigo-600" aria-hidden />
                  <h3 className="font-semibold">{name}</h3>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">{count}</span>
                </div>
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">{agents.map((a) => <li key={a}>{a}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          <div>
            <MessagesSquare className="size-6 text-indigo-600" aria-hidden />
            <h3 className="mt-3 font-semibold">Explainable results</h3>
            <p className="mt-1 text-sm text-slate-600">Scores list their components, evidence sources, confidence and any validation warnings.</p>
          </div>
          <div>
            <Users className="size-6 text-indigo-600" aria-hidden />
            <h3 className="mt-3 font-semibold">People decide</h3>
            <p className="mt-1 text-sm text-slate-600">Recruiters and HR review every recommendation. Offers are sent only after HR authorises them.</p>
          </div>
          <div>
            <ClipboardCheck className="size-6 text-indigo-600" aria-hidden />
            <h3 className="mt-3 font-semibold">Measured, not assumed</h3>
            <p className="mt-1 text-sm text-slate-600">Agent readiness is derived from recorded knowledge indexing, training runs, evaluations and benchmarks.</p>
          </div>
        </div>
        <div className="mt-12 text-center">
          <Link to="/register" className="rounded-lg bg-indigo-600 px-6 py-3 font-medium text-white hover:bg-indigo-700">Get started</Link>
        </div>
      </section>
    </>
  )
}
