import { useState } from 'react'
import { Badge, Button, Card, EmptyState, ErrorAlert, inputClass, Notice, PageHeader, Spinner, StatusBadge, formatDate } from '../../components/ui'
import { useAction, useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { FeedbackRow } from '../../types/admin'
import { JsonView, Pager } from './adminUi'
import { PAGE_SIZE, qs } from './format'

function FeedbackItem({ f, onDone }: { f: FeedbackRow; onDone: () => void }) {
  const [useForTraining, setUseForTraining] = useState(f.use_for_training)
  const review = useAction(async (review_status: 'accepted' | 'rejected', use_for_training: boolean) => {
    await api.post(`/training/feedback/${f.id}/review`, { review_status, use_for_training })
    onDone()
  })
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs">{f.agent_id}</span>
          {f.category && <Badge color="blue">{f.category}</Badge>}
          <span className="text-xs text-slate-500">from {f.submitter_role} · {formatDate(f.created_at, true)}</span>
        </div>
        <div className="flex gap-2">
          <StatusBadge status={f.review_status} />
          {f.use_for_training && <Badge color="green">used for training</Badge>}
        </div>
      </div>
      {f.comment && <p className="mt-2 text-sm text-slate-700">{f.comment}</p>}
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <JsonView value={f.original_output} summary="Original output" />
        {f.corrected_output != null && <JsonView value={f.corrected_output} summary="Suggested correction" />}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={useForTraining} onChange={(e) => setUseForTraining(e.target.checked)} />
          Use for training (accepted feedback only)
        </label>
        <Button disabled={review.pending} onClick={() => void review.run('accepted', useForTraining)}>Accept</Button>
        <Button
          variant="danger"
          disabled={review.pending}
          onClick={() => window.confirm('Reject this feedback? It will not be used for training.') && void review.run('rejected', false)}
        >
          Reject
        </Button>
      </div>
      {review.error && <div className="mt-2"><ErrorAlert message={review.error} /></div>}
    </article>
  )
}

export default function FeedbackPage() {
  const [status, setStatus] = useState('unreviewed')
  const [offset, setOffset] = useState(0)
  const list = useApi<FeedbackRow[]>(`/training/feedback${qs({ review_status: status, limit: PAGE_SIZE, offset })}`)
  return (
    <>
      <PageHeader title="Agent feedback" subtitle="Corrections submitted by users about agent outputs." />
      <Notice>
        Feedback never changes a model automatically. Only feedback that an administrator has reviewed and accepted, and explicitly marked
        “use for training”, can be included in a future training dataset.
      </Notice>
      <Card
        className="mt-6"
        title="Feedback"
        actions={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-600">Review status</span>
            <select className={inputClass} value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0) }}>
              <option value="">All</option>
              <option value="unreviewed">Unreviewed</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        }
      >
        {list.loading && !list.data && <Spinner />}
        {list.error && <ErrorAlert message={list.error} onRetry={list.reload} />}
        {list.data && list.data.length === 0 && <EmptyState title="No feedback in this view" />}
        <div className="space-y-3">{list.data?.map((f) => <FeedbackItem key={`${f.id}-${f.review_status}-${f.use_for_training}`} f={f} onDone={() => void list.reload()} />)}</div>
        {list.data && <Pager offset={offset} limit={PAGE_SIZE} count={list.data.length} onChange={setOffset} />}
      </Card>
    </>
  )
}
