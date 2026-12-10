import { FileText, Upload } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, PageHeader, Spinner, StatusBadge, Table, Td, formatDate, inputClass } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { ResumeSummary, UploadResponse } from '../../types/candidate'
import { AgentMeta, AgentWorking } from './AgentMeta'

const ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export default function ResumeAnalyzerPage() {
  const navigate = useNavigate()
  const resumes = useApi<ResumeSummary[]>('/resumes')
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [resumeId, setResumeId] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const [last, setLast] = useState<UploadResponse | null>(null)

  const upload = useAction(async (f: File) => {
    const fd = new FormData()
    fd.append('file', f)
    if (title.trim()) fd.append('title', title.trim())
    if (resumeId) fd.append('resume_id', resumeId)
    const { data } = await api.post<UploadResponse>('/resumes/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
    return data
  })

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) return setFileError('Choose a PDF or DOCX file.')
    if (!/\.(pdf|docx)$/i.test(file.name)) return setFileError('Only PDF and DOCX files are supported.')
    setFileError(null)
    const res = await upload.run(file)
    if (res) {
      setLast(res)
      setFile(null)
      setTitle('')
      void resumes.reload()
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Resume analyzer" subtitle="Upload a PDF or DOCX resume. It is parsed, scored with an explainable rubric and used for job matching." />

      <Card title="Upload a resume">
        <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
          <Field label="Resume file (PDF or DOCX)">
            <input
              type="file"
              accept={ACCEPT}
              aria-label="Resume file"
              className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-indigo-700"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </Field>
          <Field label="Upload as" hint="Choose an existing resume to add a new version to it.">
            <select className={inputClass} value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
              <option value="">New resume</option>
              {resumes.data?.map((r) => (
                <option key={r.id} value={r.id}>
                  New version of “{r.title}”
                </option>
              ))}
            </select>
          </Field>
          {!resumeId && (
            <Field label="Title (optional)">
              <input className={inputClass} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Backend developer resume" />
            </Field>
          )}
          <div className="flex items-end">
            <Button type="submit" loading={upload.pending} disabled={!file}>
              <Upload className="size-4" aria-hidden /> Upload &amp; analyse
            </Button>
          </div>
        </form>
        <div className="mt-4 space-y-3">
          {fileError && <ErrorAlert message={fileError} />}
          {upload.error && <ErrorAlert message={upload.error} />}
          {upload.pending && <AgentWorking label="Uploading and analysing your resume…" />}
          {last && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <p>
                Uploaded version {last.version.version} ({last.version.original_filename}).
                {last.analysis && <> Score: <strong>{last.analysis.result.score} / 100</strong>, completeness {last.analysis.result.completeness}%.</>}
              </p>
              <Button variant="secondary" onClick={() => navigate(`/candidate/resume/${last.resume_id}?version=${last.version.version}`)}>
                View full analysis
              </Button>
            </div>
          )}
          {last?.analysis && <AgentMeta response={last.analysis} />}
        </div>
      </Card>

      <Card title="Your resumes">
        {resumes.loading && !resumes.data ? (
          <Spinner />
        ) : resumes.error ? (
          <ErrorAlert message={resumes.error} onRetry={resumes.reload} />
        ) : !resumes.data?.length ? (
          <EmptyState title="No resumes yet">Upload your first resume above.</EmptyState>
        ) : (
          <div className="space-y-4">
            {resumes.data.map((r) => (
              <div key={r.id} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="size-4 text-slate-500" aria-hidden />
                  <Link to={`/candidate/resume/${r.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                    {r.title}
                  </Link>
                  {r.is_primary && <Badge color="blue">primary</Badge>}
                  <span className="text-xs text-slate-500">created {formatDate(r.created_at)}</span>
                </div>
                <Table head={['Version', 'File', 'Status', 'Score', 'Uploaded', '']}>
                  {[...r.versions].sort((a, b) => b.version - a.version).map((v) => (
                    <tr key={v.id}>
                      <Td>v{v.version}{v.version === r.current_version && <span className="ml-1 text-xs text-slate-400">(current)</span>}</Td>
                      <Td>{v.original_filename} <span className="text-xs text-slate-400">({Math.round(v.size_bytes / 1024)} KB)</span></Td>
                      <Td><StatusBadge status={v.status} /></Td>
                      <Td>{v.quality_score ?? '—'}</Td>
                      <Td>{formatDate(v.created_at, true)}</Td>
                      <Td>
                        <Link to={`/candidate/resume/${r.id}?version=${v.version}`} className="text-indigo-600 hover:underline">
                          Results
                        </Link>
                      </Td>
                    </tr>
                  ))}
                </Table>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
