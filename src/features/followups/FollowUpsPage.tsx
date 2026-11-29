import { useRef, useState } from 'react'
import { categoryLabel, followUpLabels, followUpStatuses, isOverdue } from '../../domain/followUps'
import type { FollowUp, FollowUpFields, Member } from '../../domain/followUps'
import type { AssetView } from '../../domain/insights'
import type { Category } from '../../domain/security'
import { EmptyState } from '../../ui/EmptyState'
import { Modal } from '../../ui/Modal'
import { FollowUpForm } from './FollowUpForm'
import { FollowUpSummary } from './FollowUpSummary'

export const taskFilters = ['all', 'active', 'overdue', ...followUpStatuses] as const
export type TaskFilter = (typeof taskFilters)[number]

export function FollowUpsPage({ tasks, rows, members, today, filter, onFilter, onDevice, onSave, onFindings }: {
  tasks: FollowUp[]; rows: AssetView[]; members: readonly Member[]; today: string; filter: TaskFilter
  onFilter: (filter: TaskFilter) => void; onDevice: (id: string, trigger?: HTMLElement, finding?: Category) => void
  onSave: (task: FollowUp, fields: FollowUpFields) => Promise<string | undefined>; onFindings: () => void
}) {
  const [editing, setEditing] = useState<FollowUp>()
  const editTrigger = useRef<HTMLButtonElement>(null)
  const filterControl = useRef<HTMLSelectElement>(null)
  function closeEditor() {
    setEditing(undefined)
    requestAnimationFrame(() => {
      const target = editTrigger.current?.isConnected ? editTrigger.current : filterControl.current
      target?.focus()
    })
  }
  const devices = new Map(rows.map((row) => [row.asset.id, row]))
  const matches = tasks.filter((task) => devices.has(task.assetId) &&
    (filter === 'all' || (filter === 'active' ? task.status !== 'done' : filter === 'overdue' ? isOverdue(task, today) : task.status === filter)))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') ||
      (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31'))
  const editingDevice = editing && devices.get(editing.assetId)?.asset

  return <div className="page">
    <div className="page-header"><div><h1 tabIndex={-1}>Work</h1>
      <p>See who’s following up, what’s due, and what still needs work.</p></div></div>
    <div className="section-head">
      <label className="task-filter">Status <select ref={filterControl} className="select" value={filter}
        onChange={(event) => onFilter(event.target.value as TaskFilter)}>
        <option value="all">All follow-ups</option><option value="active">Active follow-ups</option><option value="overdue">Overdue</option>
        {followUpStatuses.map((status) => <option key={status} value={status}>{followUpLabels[status]}</option>)}
      </select></label>
      <p role="status">{matches.length} {matches.length === 1 ? 'follow-up' : 'follow-ups'}</p>
    </div>
    {matches.length ? <ul className="finding-list">{matches.map((task) => {
      const { asset, findings } = devices.get(task.assetId)!
      const finding = findings.find(({ category }) => category === task.category)
      return <li className="finding-row task-row" key={task.id}>
        <div className="task-row-main">
          <div className="finding-head"><h2>{categoryLabel(task.category)}</h2>
            <span className="history-state">{finding ? 'Finding active' : 'Finding cleared'}</span>
          </div>
          <button className="text-link" type="button" onClick={(event) => onDevice(asset.id, event.currentTarget, task.category)}>{asset.name}</button>
          <FollowUpSummary task={task} members={members} today={today} finding={finding} />
          {finding && <p className="finding-step"><span className="label">Recommended next step</span>{finding.action}</p>}
        </div>
        <div className="page-actions"><button className="button secondary compact" type="button" aria-label={`Edit follow-up for ${asset.name}: ${categoryLabel(task.category)}`}
          onClick={(event) => { editTrigger.current = event.currentTarget; setEditing(task) }}>Edit follow-up</button></div>
      </li>
    })}</ul> : <EmptyState title={tasks.length ? 'No matching follow-ups' : 'No follow-ups yet'}
      action={tasks.length ? <button className="button secondary" type="button" onClick={() => onFilter('all')}>Show all follow-ups</button> :
        <button className="button secondary" type="button" onClick={onFindings}>Go to findings</button>}>
      {tasks.length ? 'Choose another status to see more follow-ups.' : 'Open a device with a finding to start tracking progress.'}
    </EmptyState>}
    {editing && editingDevice && <Modal title="Edit follow-up" description={`${editingDevice.name} · ${categoryLabel(editing.category)}`} onClose={closeEditor}>
      <FollowUpForm initial={editing} members={members} onCancel={closeEditor} onSave={async (fields) => {
        const error = await onSave(editing, fields)
        if (!error) closeEditor()
        return error
      }} />
    </Modal>}
  </div>
}
