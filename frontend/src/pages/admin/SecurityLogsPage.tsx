import { useState } from 'react'
import { Button, Card, EmptyState, ErrorAlert, Field, inputClass, PageHeader, Spinner, Table, Td, formatDate } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import type { SecurityLog } from '../../types/admin'
import { JsonView, Pager } from './adminUi'
import { PAGE_SIZE, qs } from './format'

const PREFIXES = ['auth.', 'admin.', 'consent.', 'account.', 'agents.']

export default function SecurityLogsPage() {
  const [input, setInput] = useState('')
  const [action, setAction] = useState('')
  const [offset, setOffset] = useState(0)
  const logs = useApi<SecurityLog[]>(`/admin/security-logs${qs({ action, limit: PAGE_SIZE, offset })}`)
  const apply = (v: string) => {
    setInput(v)
    setAction(v.trim())
    setOffset(0)
  }

  return (
    <>
      <PageHeader title="Security logs" subtitle="Audit trail of sign-ins, administrative actions, consent changes and workflows." />
      <Card>
        <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); apply(input) }}>
          <Field label="Action prefix" hint="Matches actions that start with this text.">
            <input className={inputClass} value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. auth.login" />
          </Field>
          <Button type="submit" variant="secondary">Filter</Button>
          <div className="flex flex-wrap gap-1" aria-label="Quick filters">
            {['', ...PREFIXES].map((p) => (
              <Button key={p || 'all'} variant={action === p ? 'primary' : 'ghost'} onClick={() => apply(p)}>
                {p || 'All'}
              </Button>
            ))}
          </div>
        </form>
        {logs.loading && !logs.data && <Spinner />}
        {logs.error && <ErrorAlert message={logs.error} onRetry={logs.reload} />}
        {logs.data && logs.data.length === 0 && <EmptyState title="No log entries match" />}
        {logs.data && logs.data.length > 0 && (
          <Table head={['Time', 'Action', 'User', 'IP address', 'Details']}>
            {logs.data.map((l) => (
              <tr key={l.id}>
                <Td className="whitespace-nowrap">{formatDate(l.at, true)}</Td>
                <Td className="font-mono text-xs">{l.action}</Td>
                <Td className="font-mono text-xs">{l.user_id ?? '—'}</Td>
                <Td className="font-mono text-xs">{l.ip_address ?? '—'}</Td>
                <Td className="min-w-64">
                  {l.details && typeof l.details === 'object' && Object.keys(l.details).length > 0 ? <JsonView value={l.details} summary="Details" /> : '—'}
                </Td>
              </tr>
            ))}
          </Table>
        )}
        {logs.data && <Pager offset={offset} limit={PAGE_SIZE} count={logs.data.length} onChange={setOffset} />}
      </Card>
    </>
  )
}
