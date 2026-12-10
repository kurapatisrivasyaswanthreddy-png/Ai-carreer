import { useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, inputClass, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { DatasetRow, DatasetVersionRow, TrainingJobRow } from '../../types/admin'
import { JsonView, KV } from './adminUi'
import { shortSha } from './format'

function NewVersion({ onCreated }: { onCreated: () => void }) {
  const [n, setN] = useState(400)
  const [seed, setSeed] = useState(13)
  const [created, setCreated] = useState<DatasetVersionRow | null>(null)
  const create = useAction(async () => {
    const { data } = await api.post<DatasetVersionRow>('/training/datasets', { n_resumes: n, seed })
    setCreated(data)
    onCreated()
  })
  const valid = Number.isInteger(n) && n >= 50 && n <= 5000 && Number.isInteger(seed)
  return (
    <Card title="Generate a new dataset version">
      <p className="mb-3 text-sm text-slate-600">
        Generates a synthetic, seeded resume-section dataset (no personal data). The same size and seed reproduce the same records.
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) void create.run() }}>
        <Field label="Number of resumes" hint="50 to 5000">
          <input type="number" min={50} max={5000} className={inputClass} value={n} onChange={(e) => setN(Number(e.target.value))} />
        </Field>
        <Field label="Random seed">
          <input type="number" className={inputClass} value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
        </Field>
        <Button type="submit" loading={create.pending} disabled={!valid}>Create version</Button>
      </form>
      {create.error && <div className="mt-3"><ErrorAlert message={create.error} /></div>}
      {created && (
        <p role="status" className="mt-3 text-sm text-emerald-700">
          Created {created.name} version {created.version} with {created.record_count} records.
        </p>
      )}
    </Card>
  )
}

function VersionRow({ v }: { v: DatasetVersionRow }) {
  const [job, setJob] = useState<TrainingJobRow | null>(null)
  const train = useAction(async () => {
    const { data } = await api.post<TrainingJobRow>('/training/jobs', { dataset_version_id: v.version_id })
    setJob(data)
  })
  return (
    <tr>
      <Td className="font-medium">v{v.version}</Td>
      <Td>{v.record_count}</Td>
      <Td>{v.duplicate_count}</Td>
      <Td>
        {v.split_counts ? Object.entries(v.split_counts).map(([k, c]) => <div key={k} className="text-xs">{k}: {c}</div>) : '—'}
        {v.split_strategy && <div className="text-xs text-slate-500">{v.split_strategy}</div>}
      </Td>
      <Td className="font-mono text-xs" >{<span title={v.sha256 ?? undefined}>{shortSha(v.sha256)}</span>}</Td>
      <Td>{formatDate(v.created_at, true)}</Td>
      <Td className="min-w-48">{v.validation_report ? <JsonView value={v.validation_report} summary="Validation report" /> : '—'}</Td>
      <Td>
        <Button variant="secondary" loading={train.pending} onClick={() => window.confirm(`Start a training job on version ${v.version}?`) && void train.run()}>
          Train
        </Button>
        {train.error && <p role="alert" className="mt-1 max-w-48 text-xs text-rose-700">{train.error}</p>}
        {job && (
          <p role="status" className="mt-1 text-xs text-slate-700">
            Job {job.status}. <Link to="/admin/training" className="text-indigo-600 hover:underline">View jobs</Link>
          </p>
        )}
      </Td>
    </tr>
  )
}

export default function DatasetsPage() {
  const ds = useApi<DatasetRow[]>('/training/datasets')
  return (
    <>
      <PageHeader title="Datasets" subtitle="Training data provenance, licensing, privacy and versioning." />
      <div className="space-y-6">
        <NewVersion onCreated={() => void ds.reload()} />
        {ds.loading && !ds.data && <Spinner />}
        {ds.error && <ErrorAlert message={ds.error} onRetry={ds.reload} />}
        {ds.data && ds.data.length === 0 && <EmptyState title="No datasets registered">Create a dataset version above.</EmptyState>}
        {ds.data?.map((d) => (
          <Card
            key={d.id}
            title={d.name}
            actions={
              <div className="flex flex-wrap gap-1">
                {d.is_synthetic && <Badge color="blue">synthetic</Badge>}
                <Badge color={d.contains_personal_data ? 'red' : 'green'}>{d.contains_personal_data ? 'contains personal data' : 'no personal data'}</Badge>
                <Badge color={d.license_verified ? 'green' : 'amber'}>{d.license_verified ? 'licence verified' : 'licence unverified'}</Badge>
              </div>
            }
          >
            {d.description && <p className="mb-3 text-sm text-slate-700">{d.description}</p>}
            <KV
              items={[
                ['Source', d.source],
                ['Licence', d.license],
                ['Task type', d.task_type],
                ['Responsible agent', d.responsible_agent_id ? <span className="font-mono text-xs">{d.responsible_agent_id}</span> : null],
                ['Privacy status', <StatusBadge key="p" status={d.privacy_status} />],
                ['Quality status', <StatusBadge key="q" status={d.quality_status} />],
                ['Collected', formatDate(d.collection_date)],
                ['Versions', d.versions.length],
              ]}
            />
            {!d.license_verified && <div className="mt-3"><Notice tone="warning">The licence for this dataset has not been verified.</Notice></div>}
            <div className="mt-4">
              {d.versions.length === 0 ? (
                <p className="text-sm text-slate-500">No versions.</p>
              ) : (
                <Table head={['Version', 'Records', 'Duplicates', 'Splits', 'SHA-256', 'Created', 'Validation', 'Training']}>
                  {[...d.versions].reverse().map((v) => <VersionRow key={v.version_id} v={v} />)}
                </Table>
              )}
            </div>
          </Card>
        ))}
      </div>
    </>
  )
}
