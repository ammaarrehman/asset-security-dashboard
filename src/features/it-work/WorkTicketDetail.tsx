import { ChevronDown } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { FormEvent, MouseEvent } from 'react'
import { Link } from 'react-router'
import type { WorkspaceDataSource } from '../../data/supabase/WorkspaceDataSource'
import { formatDate } from '../../domain/assets'
import { custodyLabel, isOutstanding } from '../../domain/deviceCustody'
import type { FindingHistory } from '../../domain/findingHistory'
import { categoryLabel, followUpHint, followUpLabels, followUpStatuses, isOverdue, validateFollowUp } from '../../domain/followUps'
import type { FollowUpFields, Member } from '../../domain/followUps'
import type { AssetView } from '../../domain/insights'
import { workCategories, workPriorities } from '../../domain/itWork'
import type { WorkTicket } from '../../domain/itWork'
import { ChoiceMenu } from '../../ui/Menu'
import { FindingProvenance } from '../assets/EvidenceProvenance'
import { FollowUpState } from '../followups/FollowUpSummary'
import { WorkActivity, workTime } from './WorkActivity'

export function TicketDue({ ticket, today }: { ticket: WorkTicket; today: string }) {
  const overdue = isOverdue(ticket, today)
  return ticket.dueOn ? <span className={overdue ? 'task-overdue' : undefined}>
    {overdue && <span className="work-overdue-label">Past due</span>}
    <time dateTime={ticket.dueOn}>{formatDate(ticket.dueOn)}</time>
  </span> : <span className="muted">No due date</span>
}

export function WorkTicketDetail({ ticket, source, members, today, related, historicalFinding, editable, focusDevice, onDevice, onSaveProgress }: {
  ticket: WorkTicket; source: WorkspaceDataSource; members: readonly Member[]; today: string; related?: AssetView
  historicalFinding?: FindingHistory; editable: boolean; focusDevice: boolean; onDevice: (event: MouseEvent<HTMLButtonElement>) => void
  onSaveProgress: (fields: Partial<Pick<FollowUpFields, 'status' | 'note'>>) => Promise<string | undefined>
}) {
  const pending = useRef(false)
  const noteHelp = useId()
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const finding = related?.findings.find(({ category }) => category === ticket.category)
  const hint = ticket.category && !ticket.archivedDevice ? followUpHint(ticket, finding) : undefined
  const custody = ticket.workCategory === 'return' ? related?.asset.custody : undefined
  const returnHint = custody && (ticket.status === 'done' && isOutstanding(custody)
    ? 'The device return is still outstanding in Inventory.'
    : ticket.status !== 'done' && custody.status === 'returned' ? 'The return is recorded. Review and close this ticket.' : undefined)
  const assignee = members.find(({ id }) => id === ticket.assignedTo)?.displayName

  async function save(fields: Partial<Pick<FollowUpFields, 'status' | 'note'>>) {
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setError('')
    try {
      const failure = await onSaveProgress(fields)
      if (failure) setError(failure)
      else if (fields.note !== undefined) setNote('')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = validateFollowUp({ status: ticket.status, assignedTo: null, dueOn: null, note }, [])
    if (!normalized.fields) { setError(normalized.error); return }
    if (normalized.fields.note) void save({ note: normalized.fields.note })
  }

  return <div className="modal-body ticket-detail" role="region" aria-label="Ticket details" tabIndex={0} onKeyDown={(event) => {
    if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key !== 'PageDown' && event.key !== 'PageUp') return
    event.preventDefault()
    const region = event.currentTarget
    region.scrollTop += (event.key === 'PageDown' ? 1 : -1) * region.clientHeight
  }}>
    <div className="work-detail-status">
      <span className="meta">{workCategories[ticket.workCategory]} · {workPriorities[ticket.priority]} priority</span>
      {editable ? <ChoiceMenu label="Ticket status" icon={null} buttonClass="button secondary compact" value={ticket.status}
        buttonLabel={<><FollowUpState task={ticket} /><ChevronDown size={14} aria-hidden="true" /></>}
        options={followUpStatuses.map((value) => ({ value, label: followUpLabels[value] }))}
        onChange={(status) => { if (!saving && status !== ticket.status) void save({ status }) }} /> : <FollowUpState task={ticket} />}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <dl className="detail-grid work-details">
      <div><dt>Assignee</dt><dd>{assignee ?? (ticket.assignedTo ? 'Assignee unavailable' : 'Unassigned')}</dd></div>
      <div><dt>Due date</dt><dd><TicketDue ticket={ticket} today={today} /></dd></div>
      <div><dt>Related device</dt><dd>{related
        ? <button id={`ticket-device-${ticket.id}`} className="text-link" type="button" onClick={onDevice}
          data-initial-focus={focusDevice ? '' : undefined}>{related.asset.name}</button>
        : ticket.archivedDevice ? <Link className="text-link" to={`/devices/${encodeURIComponent(ticket.archivedDevice.id)}`}>{ticket.archivedDevice.name} (archived)</Link>
          : 'No device linked'}</dd></div>
      {ticket.category && <div><dt>Finding</dt><dd>{finding?.title ?? categoryLabel(ticket.category)}
        <span className="meta work-finding-state">{ticket.archivedDevice ? 'Device archived' : finding ? 'Finding active' : 'Finding cleared'}</span></dd></div>}
      {related && custody && <div><dt>Device custody</dt><dd>{custodyLabel(custody)}</dd></div>}
    </dl>
    {hint && <p className="task-hint">{hint}</p>}
    {returnHint && <p className="task-hint">{returnHint}</p>}
    {finding && <p className="work-record-hint">To clear the finding, update the device record after checking the control.</p>}
    {ticket.description && <section className="detail-section"><h3>Description</h3><p className="notes">{ticket.description}</p></section>}
    {ticket.category && <FindingProvenance asset={related?.asset} finding={finding} history={historicalFinding} showActor />}
    {editable && <details className="work-note">
      <summary>Add progress note</summary>
      <form aria-busy={saving} data-workspace-draft={!!note} onSubmit={submit}>
        <label className="field">Progress note
          <textarea className="textarea" rows={3} value={note} maxLength={600} required aria-describedby={noteHelp}
            onChange={(event) => setNote(event.target.value)} />
        </label>
        <p id={noteHelp} className="field-help">Keep passwords and personal details out of notes. Admins and Workers can read saved notes.</p>
        <button className="button secondary compact" type="submit" disabled={saving || !note.trim()}>{saving ? 'Saving…' : 'Save note'}</button>
      </form>
    </details>}
    <WorkActivity id={ticket.id} source={source} members={members} />
    <dl className="detail-grid ticket-dates">
      <div><dt>Created</dt><dd><time dateTime={ticket.createdAt}>{workTime(ticket.createdAt)}</time></dd></div>
      <div><dt>Updated</dt><dd><time dateTime={ticket.updatedAt}>{workTime(ticket.updatedAt)}</time></dd></div>
    </dl>
  </div>
}
