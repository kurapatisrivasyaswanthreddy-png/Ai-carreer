import { Button, Card, EmptyState, ErrorAlert, Notice, PageHeader, Spinner, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { ModelRow } from '../../types/admin'
import { JsonView, PassBadge } from './adminUi'
import { metric, shortSha } from './format'

export default function ModelRegistryPage() {
  const models = useApi<ModelRow[]>('/training/models')
  const act = useAction(async (m: ModelRow, op: 'activate' | 'rollback') => {
    await api.post(`/training/models/${m.id}/${op}`)
    await models.reload()
  })
  const confirmRun = (m: ModelRow, op: 'activate' | 'rollback') => {
    const msg = op === 'activate'
      ? `Activate ${m.model_name} v${m.version}? It will replace the currently active version.`
      : `Roll back ${m.model_name} from v${m.version}${m.rollback_version != null ? ` to v${m.rollback_version}` : ''}?`
    if (window.confirm(msg)) void act.run(m, op)
  }

  return (
    <>
      <PageHeader title="Model registry" subtitle="Trained model versions, their evaluations and deployment state." />
      <Notice>A model can only be activated after it passes evaluation. Rollback is available for the active version and restores the previous one.</Notice>
      <div className="mt-6 space-y-4">
        {act.error && <ErrorAlert message={act.error} />}
        {models.loading && !models.data && <Spinner />}
        {models.error && <ErrorAlert message={models.error} onRetry={models.reload} />}
        {models.data && models.data.length === 0 && <EmptyState title="No models registered">Train a model from the Datasets page.</EmptyState>}
        {models.data && models.data.length > 0 && (
          <Card>
            <Table head={['Model', 'Dataset version', 'Algorithm / params', 'Test F1', 'Validation F1', 'Evaluation', 'Approval', 'Deployment', 'Artifact', 'Actions']}>
              {models.data.map((m) => {
                const active = m.deployment_status === 'active'
                return (
                  <tr key={m.id}>
                    <Td>
                      <p className="font-medium text-slate-900">{m.model_name} v{m.version}</p>
                      <p className="font-mono text-xs text-slate-500">{m.agent_id ?? '—'}</p>
                      <p className="text-xs text-slate-500">{formatDate(m.created_at, true)}</p>
                    </Td>
                    <Td className="font-mono text-xs">{shortSha(m.dataset_version_id)}</Td>
                    <Td>
                      <p>{m.algorithm ?? '—'}</p>
                      {m.params && Object.keys(m.params).length > 0 && <JsonView value={m.params} summary="Params" />}
                    </Td>
                    <Td>{metric(m.test_macro_f1)}</Td>
                    <Td>{metric(m.validation_macro_f1)}</Td>
                    <Td><PassBadge passed={m.evaluation_passed} /></Td>
                    <Td><StatusBadge status={m.approval_status} /></Td>
                    <Td>
                      <StatusBadge status={m.deployment_status} />
                      {m.deployed_at && <p className="mt-1 text-xs text-slate-500">{formatDate(m.deployed_at, true)}</p>}
                      {m.rollback_version != null && <p className="text-xs text-slate-500">rollback to v{m.rollback_version}</p>}
                    </Td>
                    <Td className="font-mono text-xs"><span title={m.artifact_path ?? undefined}>{shortSha(m.artifact_sha256)}</span></Td>
                    <Td>
                      <div className="flex flex-col gap-2">
                        <Button
                          disabled={act.pending || active || m.evaluation_passed !== true}
                          title={m.evaluation_passed !== true ? 'Only models that passed evaluation can be activated' : undefined}
                          onClick={() => confirmRun(m, 'activate')}
                        >
                          Activate
                        </Button>
                        {active && <Button variant="danger" disabled={act.pending} onClick={() => confirmRun(m, 'rollback')}>Rollback</Button>}
                      </div>
                    </Td>
                  </tr>
                )
              })}
            </Table>
          </Card>
        )}
      </div>
    </>
  )
}
