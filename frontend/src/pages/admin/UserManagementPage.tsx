import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Badge, Button, Card, EmptyState, ErrorAlert, Field, inputClass, PageHeader, Spinner, StatusBadge, Table, Td, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api, getErrorMessage } from '../../services/api'
import type { AdminUserRow, Company } from '../../types/admin'
import { Pager } from './adminUi'
import { PAGE_SIZE, qs } from './format'

const staffSchema = z
  .object({
    full_name: z.string().trim().min(2, 'Enter the full name').max(120),
    email: z.email('Enter a valid email address'),
    role: z.enum(['recruiter', 'hr', 'admin']),
    password: z
      .string()
      .min(12, 'Staff passwords need at least 12 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Include at least one letter')
      .regex(/\d/, 'Include at least one number'),
    company_id: z.string(),
  })
  .refine((v) => v.role === 'admin' || v.company_id !== '', { path: ['company_id'], message: 'HR and recruiter accounts must belong to a company' })
type StaffForm = z.infer<typeof staffSchema>

function CreateStaff({ companies, onCreated }: { companies: Company[]; onCreated: () => void }) {
  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<StaffForm>({
    resolver: zodResolver(staffSchema),
    defaultValues: { role: 'recruiter', company_id: '' },
  })
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const role = useWatch({ control, name: 'role' })
  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    setDone(null)
    try {
      await api.post('/admin/users', { ...v, company_id: v.role === 'admin' || !v.company_id ? null : v.company_id })
      setDone(`Created ${v.email}.`)
      reset({ role: v.role, company_id: v.company_id, full_name: '', email: '', password: '' })
      onCreated()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  })
  const err = (m?: string) => m && <span className="mt-1 block text-xs text-rose-600">{m}</span>
  return (
    <Card title="Create staff account">
      <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Full name"><input className={inputClass} {...register('full_name')} />{err(errors.full_name?.message)}</Field>
        <Field label="Email"><input type="email" autoComplete="off" className={inputClass} {...register('email')} />{err(errors.email?.message)}</Field>
        <Field label="Role">
          <select className={inputClass} {...register('role')}>
            <option value="recruiter">Recruiter</option>
            <option value="hr">HR</option>
            <option value="admin">Admin</option>
          </select>
        </Field>
        <Field label="Company">
          <select className={inputClass} disabled={role === 'admin'} {...register('company_id')}>
            <option value="">{role === 'admin' ? 'Not applicable' : 'Select a company'}</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {err(errors.company_id?.message)}
        </Field>
        <Field label="Initial password" hint="At least 12 characters with a letter and a number.">
          <input type="password" autoComplete="new-password" className={inputClass} {...register('password')} />{err(errors.password?.message)}
        </Field>
        <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-5">
          <Button type="submit" loading={isSubmitting}>Create account</Button>
          {error && <span role="alert" className="text-sm text-rose-700">{error}</span>}
          {done && <span role="status" className="text-sm text-emerald-700">{done}</span>}
        </div>
      </form>
    </Card>
  )
}

export default function UserManagementPage() {
  const [role, setRole] = useState('')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const users = useApi<{ total: number; items: AdminUserRow[] }>(`/admin/users${qs({ role, q: search, limit: PAGE_SIZE, offset })}`)
  const companies = useApi<Company[]>('/admin/companies')
  const companyName = (id: string | null) => companies.data?.find((c) => c.id === id)?.name ?? (id ? 'Unknown company' : '—')

  const update = useAction(async (id: string, body: { is_active?: boolean; company_id?: string }) => {
    await api.patch(`/admin/users/${id}`, body)
    await users.reload()
  })
  const verify = useAction(async (id: string) => {
    await api.post(`/admin/companies/${id}/verify`)
    await companies.reload()
  })

  const toggleActive = (u: AdminUserRow) => {
    if (u.is_active && !window.confirm(`Deactivate ${u.email}? They will be signed out of every session.`)) return
    void update.run(u.id, { is_active: !u.is_active })
  }

  return (
    <>
      <PageHeader title="User management" subtitle="Provision staff, manage access and verify companies." />
      <div className="space-y-6">
        {companies.data && <CreateStaff companies={companies.data} onCreated={() => void users.reload()} />}

        <Card title="Users">
          <form
            className="mb-4 flex flex-wrap items-end gap-3"
            onSubmit={(e) => { e.preventDefault(); setOffset(0); setSearch(q.trim()) }}
          >
            <Field label="Filter by role">
              <select className={inputClass} value={role} onChange={(e) => { setRole(e.target.value); setOffset(0) }}>
                <option value="">All roles</option>
                {['candidate', 'recruiter', 'hr', 'admin'].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Search name or email">
              <input className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. jane@" />
            </Field>
            <Button type="submit" variant="secondary">Search</Button>
          </form>
          {update.error && <div className="mb-3"><ErrorAlert message={update.error} /></div>}
          {users.loading && !users.data && <Spinner />}
          {users.error && <ErrorAlert message={users.error} onRetry={users.reload} />}
          {users.data && users.data.items.length === 0 && <EmptyState title="No users match these filters" />}
          {users.data && users.data.items.length > 0 && (
            <Table head={['Name', 'Email', 'Role', 'Company', 'Status', 'Last login', 'Actions']}>
              {users.data.items.map((u) => (
                <tr key={u.id}>
                  <Td className="font-medium text-slate-900">{u.full_name}</Td>
                  <Td>{u.email}</Td>
                  <Td><Badge color="blue">{u.role}</Badge></Td>
                  <Td>
                    {u.role === 'hr' || u.role === 'recruiter' ? (
                      <select
                        aria-label={`Company for ${u.email}`}
                        className={inputClass}
                        value={u.company_id ?? ''}
                        disabled={update.pending}
                        onChange={(e) => e.target.value && void update.run(u.id, { company_id: e.target.value })}
                      >
                        <option value="" disabled>Unassigned</option>
                        {(companies.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    ) : (
                      companyName(u.company_id)
                    )}
                  </Td>
                  <Td><StatusBadge status={u.is_active ? 'active' : 'deactivated'} /></Td>
                  <Td>{formatDate(u.last_login_at, true)}</Td>
                  <Td>
                    <Button variant={u.is_active ? 'danger' : 'secondary'} disabled={update.pending} onClick={() => toggleActive(u)}>
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          {users.data && <Pager offset={offset} limit={PAGE_SIZE} count={users.data.items.length} total={users.data.total} onChange={setOffset} />}
        </Card>

        <Card title="Companies">
          {verify.error && <div className="mb-3"><ErrorAlert message={verify.error} /></div>}
          {companies.loading && <Spinner />}
          {companies.error && <ErrorAlert message={companies.error} onRetry={companies.reload} />}
          {companies.data && companies.data.length === 0 && <EmptyState title="No companies yet" />}
          {companies.data && companies.data.length > 0 && (
            <>
              <p className="mb-3 text-sm text-slate-600">Verifying a company also verifies its currently unverified job listings.</p>
              <Table head={['Name', 'Industry', 'Location', 'Created', 'Verification']}>
                {companies.data.map((c) => (
                  <tr key={c.id}>
                    <Td className="font-medium text-slate-900">{c.name}</Td>
                    <Td>{c.industry ?? '—'}</Td>
                    <Td>{c.location ?? '—'}</Td>
                    <Td>{formatDate(c.created_at)}</Td>
                    <Td>
                      {c.is_verified ? (
                        <StatusBadge status="verified" />
                      ) : (
                        <Button
                          variant="secondary"
                          loading={verify.pending}
                          onClick={() => window.confirm(`Verify ${c.name}?`) && void verify.run(c.id)}
                        >
                          Verify
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </Table>
            </>
          )}
        </Card>
      </div>
    </>
  )
}
