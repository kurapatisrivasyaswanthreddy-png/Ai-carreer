import { Briefcase, Lock, Scale, ShieldCheck, UserCheck, Users } from 'lucide-react'
import { Link } from 'react-router'

const ROLES = [
  { icon: UserCheck, name: 'Candidates', text: 'Upload a resume, see how it is scored, discover and match against verified jobs, close skill gaps, practise interviews and track applications.' },
  { icon: Briefcase, name: 'Recruiters', text: 'Manage company job listings, review applicants with transparent match scores, schedule interviews and move candidates through the pipeline.' },
  { icon: Users, name: 'HR', text: 'Approve selections, authorise and send offers, and review responses. Hiring decisions and offers always require an HR person.' },
  { icon: ShieldCheck, name: 'Administrators', text: 'Provision staff accounts, verify companies, moderate jobs, and monitor agents, training, evaluations and security logs.' },
]

const PRINCIPLES = [
  { icon: Scale, title: 'Explainable scores', text: 'Every score shows the components it was built from and the evidence behind it. A compatibility score is guidance, not a probability of being hired.' },
  { icon: UserCheck, title: 'Human hiring authority', text: 'The AI recommends and explains. It never rejects, selects or sends an offer on its own; HR makes and authorises those decisions.' },
  { icon: Lock, title: 'Privacy by design', text: 'Consent controls AI processing, recruiter visibility, training use and email. You can withdraw consent or delete your account from Settings.' },
  { icon: ShieldCheck, title: 'Validated outputs', text: 'Validation agents check evidence, consistency, fairness, privacy and quality before results are shown. Critical findings go to human review.' },
]

export default function AboutPage() {
  return (
    <>
      <section className="bg-gradient-to-b from-indigo-50 to-slate-50">
        <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">About the platform</h1>
          <p className="mt-6 text-lg text-slate-600">
            AI Career Intelligence Platform helps job seekers understand their skills and opportunities, and helps recruiters and HR teams run a
            fair, evidence-based hiring process. It is built from 21 specialised AI agents coordinated by a chief orchestrator, and every result
            they produce is checked by validation agents before anyone sees it.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight">Four roles, one process</h2>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {ROLES.map(({ icon: Icon, name, text }) => (
            <article key={name} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <Icon className="size-6 text-indigo-600" aria-hidden />
              <h3 className="mt-4 font-semibold">{name}</h3>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight">How we approach AI in hiring</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {PRINCIPLES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <Icon className="mt-1 size-6 shrink-0 text-indigo-600" aria-hidden />
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight">See what each agent does</h2>
        <p className="mt-3 text-slate-600">The features page lists the agents by stage and what each part of the platform offers.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/features" className="rounded-lg border border-slate-300 bg-white px-6 py-3 font-medium text-slate-800 hover:bg-slate-100">Explore features</Link>
          <Link to="/register" className="rounded-lg bg-indigo-600 px-6 py-3 font-medium text-white hover:bg-indigo-700">Create an account</Link>
        </div>
      </section>
    </>
  )
}
