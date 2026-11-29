import { brand } from '../../brand/brand'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { inventoryKeys } from '../../app/providers'
import type { DataSource } from '../../data/DataSource'
import { fieldLimits, formatDate } from '../../domain/assets'
import type { Asset } from '../../domain/assets'
import { custodyLabel, isOutstanding } from '../../domain/deviceCustody'
import type { CustodyChange, HolderKind } from '../../domain/deviceCustody'

export const custodyActions = {
  issued: 'Issue device',
  return_requested: 'Request return',
  returned: 'Record return',
} as const

export function DeviceCustody({ asset, canIssue, canReturn, fullRecord, loadHistory, onChange, returnWork }: {
  asset: Asset
  canIssue: boolean
  canReturn: boolean
  fullRecord: boolean
  loadHistory?: NonNullable<DataSource['custodyHistory']>
  returnWork?: ReactNode
  onChange: (action: CustodyChange['action']) => void
}) {
  const custody = asset.custody
  const outstanding = isOutstanding(custody)
  const Heading = fullRecord ? 'h2' : 'h3'
  return <section className="detail-section device-custody">
    <Heading tabIndex={-1} data-action="custody">Device custody</Heading>
    <p className="custody-status" role="status"><strong>{custodyLabel(custody)}</strong>
      {custody?.holder && <span>Holding device: {custody.holder}</span>}
    </p>
    {canIssue && !outstanding && <button className="button secondary compact" type="button" onClick={() => onChange('issued')}>{custodyActions.issued}</button>}
    {canReturn && outstanding && <div className="page-actions">
      {custody?.status === 'issued' && <button className="button secondary compact" type="button" onClick={() => onChange('return_requested')}>{custodyActions.return_requested}</button>}
      <button className="button secondary compact" type="button" onClick={() => onChange('returned')}>{custodyActions.returned}</button>
    </div>}
    {custody?.status === 'return_requested' && returnWork && <div className="page-actions">{returnWork}</div>}
    {loadHistory && custody && <CustodyHistory assetId={asset.id} load={loadHistory} />}
  </section>
}

export function CustodyHistory({ assetId, load }: {
  assetId: string
  load: NonNullable<DataSource['custodyHistory']>
}) {
  const [open, setOpen] = useState(false)
  const history = useInfiniteQuery({
    queryKey: [...inventoryKeys.all, 'custody-history', assetId], initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => load(assetId, pageParam), getNextPageParam: (page) => page.next,
    enabled: open,
  })
  const entries = history.data?.pages.flatMap((page) => page.entries) ?? []
  return <details className="custody-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Custody history</summary>
    {open && history.isPending && <p role="status" className="meta">Loading custody history…</p>}
    {open && history.isError && <div>
      <p role="alert" className="field-error">Custody history could not be loaded.</p>
      <button className="button secondary compact" type="button" onClick={() => void (history.isFetchNextPageError ? history.fetchNextPage() : history.refetch())}>Try again</button>
    </div>}
    {open && history.isSuccess && !entries.length && <p className="meta">No handoffs have been recorded.</p>}
    {open && entries.length > 0 && <ol className="custody-timeline" role="list" aria-label="Recorded handoffs">
      {entries.map((entry) => <li key={entry.id}>
        <p><strong>{entry.holder}</strong> <span className="meta">· {entry.kind === 'employee' ? 'Employee' : 'Volunteer'}</span></p>
        <dl className="detail-grid">
          <div><dt>Handed off</dt><dd><time dateTime={entry.handedOffOn}>{formatDate(entry.handedOffOn)}</time></dd></div>
          {entry.requestedAt && <div><dt>Return requested</dt><dd><time dateTime={entry.requestedAt}>{formatDate(entry.requestedAt.slice(0, 10))}</time></dd></div>}
          {entry.returnedOn && <div><dt>Returned</dt><dd><time dateTime={entry.returnedOn}>{formatDate(entry.returnedOn)}</time></dd></div>}
        </dl>
        {entry.note && <p className="notes">{entry.note}</p>}
      </li>)}
    </ol>}
    {open && history.hasNextPage && !history.isError && <button className="button secondary compact" type="button"
      disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
      {history.isFetchingNextPage ? 'Loading…' : 'Show older handoffs'}</button>}
  </details>
}

export function CustodyForm({ action, today, holder, onCancel, onSave }: {
  action: CustodyChange['action']
  today: string
  holder?: string | null
  onCancel: () => void
  onSave: (change: CustodyChange) => Promise<string | undefined>
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const issuing = action === 'issued'
  const requesting = action === 'return_requested'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const fields = new FormData(event.currentTarget)
    const on = String(fields.get('date') ?? '')
    const recipient = String(fields.get('holder') ?? '').trim()
    if (issuing && !recipient) {
      setError('Enter the name of the person receiving the device.')
      const control = event.currentTarget.elements.namedItem('holder')
      if (control instanceof HTMLElement) control.focus()
      return
    }
    const change: CustodyChange = issuing
      ? { action, on, holder: recipient, kind: fields.get('kind') as HolderKind, note: String(fields.get('note') ?? '').trim() }
      : requesting ? { action } : { action, on }
    setSaving(true)
    setError('')
    try {
      setError(await onSave(change) ?? '')
    } finally {
      setSaving(false)
    }
  }

  return <form className="asset-form" data-workspace-form aria-busy={saving} onSubmit={(event) => void submit(event)}>
    <div className="panel-edit custody-fields">
      {issuing ? <>
        <p className="field-help">Record who received the device and when. The recipient does not need an {brand.name} account.</p>
        <label className="field">Recipient name
          <input className="input" name="holder" required maxLength={fieldLimits.name} data-initial-focus />
        </label>
        <label className="field">Recipient type
          <select className="select" name="kind" defaultValue="" required>
            <option value="" disabled>Choose employee or volunteer</option>
            <option value="employee">Employee</option><option value="volunteer">Volunteer</option>
          </select>
        </label>
      </> : <p className="field-help">{requesting
        ? `Record that you’ve asked ${holder ?? 'the holder'} to return the device. Contact them directly.`
        : `Confirm the device is back from ${holder ?? 'the holder'}. Record the date it came back.`}</p>}
      {!requesting && <label className="field">{issuing ? 'Handoff date' : 'Return date'}
        <input className="input" name="date" type="date" min="0001-01-01" max={today} defaultValue={today} required
          data-initial-focus={issuing ? undefined : ''} />
      </label>}
      {issuing && <label className="field">Handoff note (optional)
        <textarea className="textarea" name="note" maxLength={fieldLimits.notes} rows={3} />
      </label>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
    <div className="panel-foot panel-foot-inline">
      <button className="button secondary" type="button" onClick={onCancel} data-initial-focus={requesting ? '' : undefined}>Cancel</button>
      <button className="button primary" type="submit" disabled={saving}>{saving ? 'Saving…' : custodyActions[action]}</button>
    </div>
  </form>
}
