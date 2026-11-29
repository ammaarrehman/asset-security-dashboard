import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { followUpStatuses, followUpLabels, validateFollowUp } from '../../domain/followUps'
import type { FollowUp, FollowUpFields, Member } from '../../domain/followUps'
import { formatDate } from '../../domain/assets'

export function FollowUpForm({ initial, members, onSave, onCancel, inPanel, progressOnly }: {
  initial?: FollowUp; members: readonly Member[]; onSave: (fields: FollowUpFields) => Promise<string | undefined>
  onCancel: () => void; inPanel?: boolean; progressOnly?: boolean
}) {
  const [draft, setDraft] = useState<FollowUpFields>(initial ??
    { status: 'open', assignedTo: null, dueOn: null, note: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const workspace = import.meta.env.VITE_APP_MODE === 'workspace'
  const dirty = workspace ? draft.status !== (initial?.status ?? 'open') || draft.assignedTo !== (initial?.assignedTo ?? null) ||
    draft.dueOn !== (initial?.dueOn ?? null) || draft.note !== (initial?.note ?? '') : undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const result = validateFollowUp(draft, members)
    if (!result.fields) {
      setError(result.error)
      return
    }
    pending.current = true
    setSaving(true)
    try {
      setError((await onSave(result.fields)) ?? '')
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return <form className="asset-form" aria-busy={saving} data-workspace-draft={dirty} onSubmit={(event) => void submit(event)}>
    <div className={inPanel ? 'panel-edit' : 'modal-body'}>
      <div className="form-grid">
        {initial && progressOnly && <dl className="task-details full">
          <div><dt>Assigned to</dt><dd>{members.find(({ id }) => id === initial.assignedTo)?.displayName ?? 'Unassigned'}</dd></div>
          <div><dt>Due date</dt><dd>{initial.dueOn ? formatDate(initial.dueOn) : 'No due date'}</dd></div>
        </dl>}
        {initial && <label className="field">Status
          <select className="select" data-initial-focus value={draft.status}
            onChange={(event) => setDraft({ ...draft, status: event.target.value as FollowUpFields['status'] })}>
            {followUpStatuses.map((status) => <option key={status} value={status}>{followUpLabels[status]}</option>)}
          </select>
        </label>}
        {!progressOnly && <><label className="field">Assignee
          <select className="select" data-initial-focus={initial ? undefined : ''} value={draft.assignedTo ?? ''}
            onChange={(event) => setDraft({ ...draft, assignedTo: event.target.value || null })}>
            <option value="">Unassigned</option>
            {members.map(({ id, displayName }) => <option key={id} value={id}>{displayName}</option>)}
          </select>
        </label>
        <label className="field">Due date
          <input className="input" type="date" min="0001-01-01" max="9999-12-31" value={draft.dueOn ?? ''}
            onChange={(event) => setDraft({ ...draft, dueOn: event.target.value || null })} />
        </label>
        </>}
        <label className="field full">{workspace ? 'New progress note (optional)' : 'Progress note'}
          <textarea className="textarea" rows={3} value={draft.note} aria-describedby={workspace ? 'follow-up-note-help' : undefined}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
        </label>
        {workspace && <p id="follow-up-note-help" className="field-help full">Notes are kept in the IT Work activity history. Workspace Admins and Workers can read them.</p>}
        <p className="field-help full">Marking a follow-up Done leaves the device record unchanged.</p>
        {error && <p className="field-error full" role="alert">{error}</p>}
      </div>
    </div>
    <div className={inPanel ? 'panel-foot panel-foot-inline' : 'modal-footer'}>
      <button className="button secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
      <button className="button primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save follow-up'}</button>
    </div>
  </form>
}
