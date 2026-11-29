import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { staleWriteMessage } from '../../data/DataSource'
import { canRetryWorkStatus } from '../../data/workCapacity'
import { ChangeConflict, changedFields } from '../../ui/SharedStates'
import { categoryLabel, followUpLabels, followUpStatuses, validateFollowUp } from '../../domain/followUps'
import type { FollowUpStatus, Member } from '../../domain/followUps'
import type { AssetView } from '../../domain/insights'
import { workCategories, workPriorities } from '../../domain/itWork'
import type { TicketFields, WorkCategory, WorkPriority, WorkTicket } from '../../domain/itWork'
import type { Category } from '../../domain/security'

export function TicketForm({ ticket, latest, device, category, rows, members, admin, onCancel, onSave, onSaveStatus }: {
  ticket?: WorkTicket
  latest?: WorkTicket
  device: string | null
  category: WorkCategory
  rows: AssetView[]
  members: readonly Member[]
  admin: boolean
  onCancel: () => void
  onSave: (fields: TicketFields, finding: Category | null) => Promise<string | undefined>
  onSaveStatus?: (status: FollowUpStatus) => Promise<string | undefined>
}) {
  const [draft, setDraft] = useState<TicketFields>(ticket ? { ...ticket, note: '' } : {
    title: '', description: '', assetId: device, workCategory: category, priority: 'normal',
    status: 'open', assignedTo: null, dueOn: null, note: '',
  })
  const [finding, setFinding] = useState<Category | null>(ticket?.category ?? null)
  const [error, setError] = useState('')
  const [statusSaved, setStatusSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const noteHelp = useId()
  const detailsEditable = admin || !ticket
  const canLink = detailsEditable && !ticket?.category && !ticket?.archivedDevice
  const related = rows.find(({ asset }) => asset.id === draft.assetId)
  const assignable = members.filter(({ role }) => role !== 'viewer')
  const canSaveStatusOnly = onSaveStatus && ticket && draft.status !== ticket.status && canRetryWorkStatus(error, draft.status === 'done')

  async function save(change: () => Promise<string | undefined>, statusOnly = false) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setStatusSaved(false)
    try {
      const failure = await change()
      setError(failure ?? '')
      if (statusOnly && !failure) setStatusSaved(true)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = validateFollowUp(draft, assignable)
    if (!normalized.fields) { setError(normalized.error); return }
    const title = draft.title.trim()
    const description = draft.description.trim()
    if (!title || (!ticket?.category && !description)) {
      setError('Enter a title and describe the work needed.')
      return
    }
    void save(() => onSave({ ...draft, ...normalized.fields, title, description }, finding))
  }

  return <form className="asset-form" aria-busy={saving} onSubmit={submit}>
    <div className="modal-body">
      <div className="form-grid">
        {detailsEditable && <>
          <label className="field full">Title
            <input className="input" data-initial-focus value={draft.title} maxLength={100} required
              onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          </label>
          <label className="field full">Description
            <textarea className="textarea" rows={3} value={draft.description} maxLength={600} required={!ticket?.category}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
          </label>
          <label className="field">Category
            <select className="select" value={draft.workCategory} disabled={!!ticket?.category}
              onChange={(event) => { setDraft({ ...draft, workCategory: event.target.value as WorkCategory }); setFinding(null) }}>
              {Object.entries(workCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">Priority
            <select className="select" value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value as WorkPriority })}>
              {Object.entries(workPriorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {canLink ? <label className="field full">Related device
            <select className="select" value={draft.assetId ?? ''} onChange={(event) => {
              setDraft({ ...draft, assetId: event.target.value || null })
              setFinding(null)
            }}>
              <option value="">No device linked</option>
              {rows.map(({ asset }) => <option key={asset.id} value={asset.id}>{asset.assetTag ? `${asset.name} · ${asset.assetTag}` : asset.name}</option>)}
            </select>
          </label> : <p className="field-help full">{ticket?.archivedDevice ? `${ticket.archivedDevice.name} (archived)` : related?.asset.name}
            {ticket?.category && ` · ${categoryLabel(ticket.category)}`}</p>}
          {admin && !ticket && draft.workCategory === 'security' && !!related?.findings.length &&
            <label className="field full">Related finding
              <select className="select" value={finding ?? ''} onChange={(event) => setFinding(event.target.value as Category || null)}>
                <option value="">No finding linked</option>
                {related.findings.map(({ category, title }) => <option key={category} value={category}>{title}</option>)}
              </select>
            </label>}
        </>}
        {admin && <>
          <label className="field">Task assignee
            <select className="select" value={draft.assignedTo ?? ''} onChange={(event) => setDraft({ ...draft, assignedTo: event.target.value || null })}>
              <option value="">Unassigned</option>
              {assignable.map(({ id, displayName }) => <option key={id} value={id}>{displayName}</option>)}
            </select>
          </label>
          <label className="field">Due date
            <input className="input" type="date" min="0001-01-01" max="9999-12-31" value={draft.dueOn ?? ''}
              onChange={(event) => setDraft({ ...draft, dueOn: event.target.value || null })} />
          </label>
        </>}
        {ticket && <label className="field">Status
          <select className="select" data-initial-focus={detailsEditable ? undefined : ''} value={draft.status}
            onChange={(event) => setDraft({ ...draft, status: event.target.value as FollowUpStatus })}>
            {followUpStatuses.map((status) => <option key={status} value={status}>{followUpLabels[status]}</option>)}
          </select>
        </label>}
        <label className="field full">New progress note (optional)
          <textarea className="textarea" rows={3} value={draft.note} maxLength={600} aria-describedby={noteHelp}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
        </label>
        <p id={noteHelp} className="field-help full">Notes are kept in activity history and visible to workspace Admins and Workers. Keep passwords and personal details out of notes.</p>
        {statusSaved && <p className="field-help full" role="status">Status saved. Your note and other edits are still in this form.</p>}
        {ticket?.workCategory === 'security' && <p className="field-help full">Update the device record after checking its controls.</p>}
        {ticket?.workCategory === 'return' && <p className="field-help full">Record the physical return in Device Details.</p>}
        {error === staleWriteMessage && latest ? <ChangeConflict at={latest.updatedAt} discard={onCancel}
          fields={changedFields(ticket, latest, admin ? { status: 'Status', title: 'Title', description: 'Description',
            priority: 'Priority', assignedTo: 'Assignee', dueOn: 'Due date', assetId: 'Related device', workCategory: 'Category' }
            : { status: 'Status' })} /> : error && <p className="field-error full" role="alert">{error}</p>}
      </div>
    </div>
    <div className="modal-footer">
      <button className="button secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      {canSaveStatusOnly && <button className="button secondary" type="button" disabled={saving}
        onClick={() => void save(() => onSaveStatus(draft.status), true)}>Save status only</button>}
      <button className="button primary" type="submit" disabled={saving}>{saving ? 'Saving…' : ticket ? 'Save changes' : 'Create ticket'}</button>
    </div>
  </form>
}
