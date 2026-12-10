import { Bell } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, EmptyState, ErrorAlert, PageHeader, Spinner, cx, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import { Pager } from '../admin/adminUi'
import { PAGE_SIZE, qs } from '../admin/format'

interface NotificationItem {
  id: string
  kind: string
  title: string
  body: string | null
  link: string | null
  is_read: boolean
  created_at: string
}

function Item({ n }: { n: NotificationItem }) {
  const content = (
    <div className="flex gap-3">
      <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.is_read ? 'bg-transparent' : 'bg-indigo-600')} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={cx('text-sm', n.is_read ? 'text-slate-700' : 'font-semibold text-slate-900')}>
          {n.title}
          {!n.is_read && <span className="sr-only"> (unread)</span>}
        </p>
        {n.body && <p className="mt-0.5 text-sm text-slate-600">{n.body}</p>}
        <p className="mt-1 text-xs text-slate-500">{n.kind.replace(/_/g, ' ')} · {formatDate(n.created_at, true)}</p>
      </div>
    </div>
  )
  const cls = 'block rounded-lg px-3 py-3 hover:bg-slate-50'
  if (!n.link) return <li className={cls}>{content}</li>
  const external = /^https?:\/\//.test(n.link)
  return (
    <li>
      {external ? (
        <a href={n.link} target="_blank" rel="noopener noreferrer" className={cls}>{content}</a>
      ) : (
        <Link to={n.link} className={cls}>{content}</Link>
      )}
    </li>
  )
}

export default function NotificationsPage() {
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [offset, setOffset] = useState(0)
  const list = useApi<{ unread: number; items: NotificationItem[] }>(`/notifications${qs({ unread_only: unreadOnly || null, limit: PAGE_SIZE, offset })}`)
  const readAll = useAction(async () => {
    await api.post('/notifications/read-all')
    await list.reload()
  })
  const unread = list.data?.unread ?? 0

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={list.data ? `${unread} unread` : undefined}
        actions={<Button variant="secondary" loading={readAll.pending} disabled={unread === 0} onClick={() => void readAll.run()}>Mark all as read</Button>}
      />
      <Card
        title={<span className="inline-flex items-center gap-2"><Bell className="size-4" aria-hidden /> Inbox</span>}
        actions={
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setOffset(0) }} /> Unread only
          </label>
        }
      >
        {readAll.error && <div className="mb-3"><ErrorAlert message={readAll.error} /></div>}
        {list.loading && !list.data && <Spinner />}
        {list.error && <ErrorAlert message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyState title={unreadOnly ? 'No unread notifications' : 'No notifications yet'} />}
        {list.data && list.data.items.length > 0 && (
          <ul className="divide-y divide-slate-100">{list.data.items.map((n) => <Item key={n.id} n={n} />)}</ul>
        )}
        {list.data && <Pager offset={offset} limit={PAGE_SIZE} count={list.data.items.length} onChange={setOffset} />}
      </Card>
    </>
  )
}
