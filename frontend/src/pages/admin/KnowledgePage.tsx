import { useState } from 'react'
import { Badge, Button, Card, EmptyState, ErrorAlert, PageHeader, Spinner, StatCard, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { KnowledgeDoc } from '../../types/admin'
import { JsonView } from './adminUi'

interface IngestReport {
  ingested?: unknown[]
  unchanged?: unknown[]
  embedding_model?: string
  [key: string]: unknown
}

export default function KnowledgePage() {
  const docs = useApi<KnowledgeDoc[]>('/training/knowledge')
  const [showOld, setShowOld] = useState(false)
  const [report, setReport] = useState<IngestReport | null>(null)
  const ingest = useAction(async () => {
    const { data } = await api.post<IngestReport>('/training/knowledge/ingest')
    setReport(data)
    await docs.reload()
  })
  const rows = (docs.data ?? []).filter((d) => showOld || d.is_current)

  return (
    <>
      <PageHeader
        title="Knowledge base"
        subtitle="Documents indexed for retrieval, with the agents allowed to read each one."
        actions={<Button loading={ingest.pending} onClick={() => void ingest.run()}>Re-ingest knowledge</Button>}
      />
      <div className="space-y-6">
        {ingest.error && <ErrorAlert message={ingest.error} />}
        {report && (
          <Card title="Ingestion report">
            <div className="grid gap-3 sm:grid-cols-3" role="status">
              <StatCard label="Ingested or updated" value={Array.isArray(report.ingested) ? report.ingested.length : '—'} />
              <StatCard label="Unchanged" value={Array.isArray(report.unchanged) ? report.unchanged.length : '—'} />
              <StatCard label="Embedding model" value={<span className="text-base">{report.embedding_model ?? '—'}</span>} />
            </div>
            <div className="mt-3"><JsonView value={report} summary="Full report" /></div>
          </Card>
        )}
        <Card
          title="Documents"
          actions={
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} /> Show superseded versions
            </label>
          }
        >
          {docs.loading && !docs.data && <Spinner />}
          {docs.error && <ErrorAlert message={docs.error} onRetry={docs.reload} />}
          {docs.data && rows.length === 0 && <EmptyState title="No knowledge documents indexed">Use “Re-ingest knowledge” to index the knowledge files.</EmptyState>}
          {rows.length > 0 && (
            <Table head={['Domain', 'Title', 'Version', 'Chunks', 'Allowed agents', 'Licence', 'Embedding model', 'Updated']}>
              {rows.map((d) => (
                <tr key={d.id}>
                  <Td><Badge color="blue">{d.domain}</Badge></Td>
                  <Td>
                    <p className="font-medium text-slate-900">{d.title}</p>
                    <p className="font-mono text-xs text-slate-500">{d.source_path}</p>
                  </Td>
                  <Td>v{d.version} {d.is_current ? <StatusBadge status="active" /> : <Badge>superseded</Badge>}</Td>
                  <Td>{d.chunk_count}</Td>
                  <Td>
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {d.allowed_agents.length ? d.allowed_agents.map((a) => <span key={a} className="font-mono text-xs">{a}</span>) : '—'}
                    </div>
                  </Td>
                  <Td>{d.license ?? '—'}</Td>
                  <Td className="font-mono text-xs">{d.embedding_model ?? '—'}</Td>
                  <Td>{formatDate(d.updated_at)}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  )
}
