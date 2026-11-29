import { ArrowRight, Folder, Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { categoryLabel, relatedFollowUp } from '../../domain/followUps'
import type { FollowUp, FollowUpFields, Member } from '../../domain/followUps'
import { findingHistoryState } from '../../domain/findingHistory'
import type { FindingHistory } from '../../domain/findingHistory'
import type { Category } from '../../domain/security'
import { FollowUpForm } from '../followups/FollowUpForm'
import { FollowUpSummary } from '../followups/FollowUpSummary'
import { formatDate } from '../../domain/assets'
import type { Asset, AssetInput } from '../../domain/assets'
import { controls, controlState, recordFields } from '../../domain/insights'
import type { AssetView } from '../../domain/insights'
import { ContextPanel } from '../../app/shell/ContextPanel'
import { DeviceIcon, Evidence, FindingKind, FindingLifecycle, StateGlyph, StatusBadge } from '../../ui/Badges'
import { AssetForm } from './AssetForm'
import { EvidenceProvenance, FindingProvenance } from './EvidenceProvenance'
import { custodyActions, CustodyForm, DeviceCustody } from './DeviceCustody'
import type { DataSource } from '../../data/DataSource'
import { isOutstanding } from '../../domain/deviceCustody'
import type { CustodyChange, CustodySummary } from '../../domain/deviceCustody'

import type { RecordNavigation } from './DeviceRecordPage'

const DeviceRecordPage = lazy(async () => ({ default: (await import('./DeviceRecordPage')).DeviceRecordPage }))

type Mode = 'view' | 'edit' | 'delete'
const statusDescriptions = {
  healthy: 'No gaps flagged in the record. Verify controls independently.',
  attention: 'Review the recorded gaps.',
  unknown: 'Some controls or review dates need checking.',
}

/** The selected device: what is recorded, what the rules find, and the next step. Edits happen here, in place. */
export function DevicePanel({ row, docked, today, tasks, members, history, selectedFinding, onClose, onSave, onDelete, onSaveTask, canEdit, canDelete, canCreateTask, canEditTask, workspace: workspaceOptions, readOnly, mapRecord, custody, work, newWork, returnWork, fullRecord, onOpenPage, startReturn }: {
  fullRecord?: { navigation: RecordNavigation; history: ReactNode }; onOpenPage?: () => void; startReturn?: boolean
  row: AssetView; docked: boolean; today: string; onClose: () => void
  canEdit?: boolean; canDelete?: boolean; canCreateTask?: boolean; canEditTask?: (task: FollowUp) => boolean
  workspace?: { worker: boolean }; readOnly?: boolean; mapRecord?: boolean
  work?: ReactNode; newWork?: ReactNode; returnWork?: ReactNode
  onSave: (asset: AssetInput, version?: number, assignedTo?: string | null) => Promise<string | undefined>
  onDelete: (version?: number) => Promise<string | undefined>
  tasks: FollowUp[]; members: readonly Member[]
  history: FindingHistory[]; selectedFinding?: Category
  onSaveTask: (category: Category, fields: FollowUpFields, task?: FollowUp) => Promise<string | undefined>
  custody?: {
    canIssue: boolean
    canReturn: boolean
    loadHistory?: NonNullable<DataSource['custodyHistory']>
    onSave: (expected: CustodySummary | undefined, change: CustodyChange) => Promise<string | undefined>
  }
}) {
  const { asset, findings, status } = row
  const workspace = import.meta.env.VITE_APP_MODE === 'workspace' ? workspaceOptions : undefined
  const fromMap = import.meta.env.VITE_APP_MODE === 'workspace' && mapRecord
  const [editRecord, setEditRecord] = useState<Asset>()
  const [mode, setMode] = useState<Mode>('view')
  const [taskEditor, setTaskEditor] = useState<{ category: Category; opener: string; task?: FollowUp }>()
  const [custodyEditor, setCustodyEditor] = useState<{ action: CustodyChange['action']; expected?: CustodySummary } | undefined>(
    () => startReturn ? { action: 'returned', expected: asset.custody } : undefined)
  const [deleteError, setDeleteError] = useState('')
  const refocus = useRef<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const target = refocus.current
    refocus.current = null
    const container = panel.current?.closest('[data-device-panel], [data-device-record]')
    if (taskEditor || (import.meta.env.VITE_APP_MODE === 'workspace' && custodyEditor)) {
      container?.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    }
    else if (mode === 'view' && target) {
      const actions = Array.from(container?.querySelectorAll<HTMLElement>('[data-action]') ?? [])
      const action = actions.find((node) => node.dataset.action === target) ??
        actions.find((node) => node.dataset.findingAction === target)
      const focus = action ?? container?.querySelector<HTMLElement>('h1, h2')
      focus?.focus()
    }
    if (mode === 'delete') container?.querySelector<HTMLElement>('[data-action="cancel-delete"]')?.focus()
    if (mode === 'edit') container?.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
  }, [mode, taskEditor, custodyEditor, docked])

  const back = (target: 'edit' | 'delete') => { refocus.current = target; setMode('view') }
  const closeTask = (target: string) => { refocus.current = target; setTaskEditor(undefined) }
  const closeCustody = () => { refocus.current = 'custody'; setCustodyEditor(undefined) }
  const selected = findings.find(({ category }) => category === selectedFinding)
  const priority = selected ?? findings.find(({ kind }) => kind === 'gap') ?? findings[0]
  const ordered = priority ? [priority, ...findings.filter((finding) => finding !== priority)] : []
  const focusedResolution = !selected && history.find(({ category, resolvedAt }) => category === selectedFinding && resolvedAt)
  const paired = new Map(findings.map(({ category }) => [category, relatedFollowUp(tasks, asset.id, category)]))
  const otherTasks = tasks.filter((task) => paired.get(task.category)?.id !== task.id)
  const assignee = members.find(({ id }) => id === asset.assignedTo)?.displayName
  const followUpAssigneeLabel = fromMap ? 'Follow-up assignee' : undefined
  const recordAssignee = assignee ?? (fromMap && asset.assignedTo ? 'Record keeper unavailable' : 'Unassigned')
  const missingMetadata = workspace ? 'Not collected' : 'Not recorded'
  const details = [
    ['Device type', asset.type], ['Operating system', asset.os || missingMetadata],
    ...(import.meta.env.VITE_APP_MODE === 'workspace' && workspace && !readOnly ? [['Asset tag', asset.assetTag || 'Not collected']] : []),
    ['Last reviewed', formatDate(asset.reviewed)],
    ...(asset.updatedAt ? [['Last updated', formatDate(asset.updatedAt.slice(0, 10))]] : []),
  ]

  const subtitle = <p className="meta">{asset.demo ? 'Fictional demo device' : 'Device record'}</p>

  if (import.meta.env.VITE_APP_MODE === 'workspace' && custodyEditor && custody) {
    const { action, expected } = custodyEditor
    return <ContextPanel docked={docked && !fullRecord} panelKey={asset.id + ':custody'} title={custodyActions[action]}
      subtitle={<p className="meta">{asset.name}</p>} onClose={closeCustody}>
      <div className="panel-editor" ref={panel}><CustodyForm action={action} today={today} holder={expected?.holder}
        onCancel={closeCustody} onSave={async (change) => {
          const error = await custody.onSave(expected, change)
          if (!error) closeCustody()
          return error
        }} /></div>
    </ContextPanel>
  }

  if (taskEditor) {
    const { category, task, opener } = taskEditor
    const cancel = () => closeTask(opener)
    return <ContextPanel docked={docked && !fullRecord} panelKey={asset.id} title={task ? 'Edit follow-up' : 'New follow-up'}
      subtitle={<p className="meta">{asset.name} · {categoryLabel(category)}</p>} onClose={cancel}>
      <div className="panel-editor" ref={panel}><FollowUpForm initial={task} progressOnly={workspace?.worker} members={members.filter(({ role }) => role !== 'viewer')} onCancel={cancel} inPanel onSave={async (fields) => {
        const error = await onSaveTask(category, fields, task)
        if (!error) cancel()
        return error
      }} /></div>
    </ContextPanel>
  }

  if (mode === 'edit' && canEdit !== false) return <ContextPanel docked={docked && !fullRecord} panelKey={asset.id + ':edit'} title={`Edit ${asset.name}`} subtitle={subtitle}
    lead={<DeviceIcon type={asset.type} size={20} />} onClose={() => back('edit')}>
    <div className="panel-editor" ref={panel}>
      <AssetForm initial={editRecord ?? asset} fresh={editRecord && { previous: editRecord, latest: asset, discard: () => back('edit') }} today={today} controlsOnly={workspace?.worker} workspace={!!workspace}
        assignment={workspace && !workspace.worker ? { value: editRecord?.assignedTo, members: members.filter(({ role }) => role !== 'viewer') } : undefined} bodyClass="panel-edit" footerClass="panel-foot panel-foot-inline"
        onSubmit={async (values, assignee) => {
          const error = await onSave(values, editRecord?.version, assignee)
          if (!error) back('edit')
          return error
        }}
        footer={<><span className="spacer" /><button className="button secondary" type="button" onClick={() => back('edit')}>Cancel</button>
          <button className="button primary" type="submit">Save changes</button></>} />
    </div>
  </ContextPanel>

  const startArchive = () => { setEditRecord(asset); setDeleteError(''); setMode('delete') }
  const footer = mode === 'delete' && canDelete !== false
    ? <div className="confirm-inline" role="group" aria-label={workspace ? 'Confirm archive' : 'Confirm delete'}>
        {workspace ? <p><strong>Archive “{asset.name}”?</strong> This removes the device from Inventory. Its tickets, finding history, and custody history are retained.</p>
          : <p><strong>Delete “{asset.name}”?</strong> This removes the device and its follow-ups from this browser. This cannot be undone.</p>}
        {deleteError && <p className="field-error" role="alert">{deleteError}</p>}
        <div className="actions">
          <button className="button secondary" type="button" data-action="cancel-delete" onClick={() => back('delete')}>Cancel</button>
          <button className="button danger" type="button" onClick={async () => setDeleteError((await onDelete(editRecord?.version)) ?? '')}>{workspace ? 'Archive device' : 'Delete device'}</button>
        </div>
      </div>
    : (canEdit === false && canDelete === false && !(import.meta.env.VITE_APP_MODE === 'workspace' && newWork)) ? undefined : <>
        {import.meta.env.VITE_APP_MODE === 'workspace' && newWork}
        {!workspace && canDelete !== false && <button className="button danger-quiet" type="button" data-action="delete" onClick={startArchive}>
          <Trash2 size={16} aria-hidden="true" /> Delete device</button>}
        {canEdit !== false && <button className="button primary" type="button" data-action="edit" onClick={() => { setEditRecord(asset); setMode('edit') }}>
          <Pencil size={15} aria-hidden="true" /> Edit device</button>}
      </>

  function editFollowUp(task: FollowUp) {
    return <>
      {import.meta.env.VITE_APP_MODE === 'workspace' && workspace &&
        <Link className="text-link task-action" to={`/work?ticket=${task.id}`}>View activity
          <span className="sr-only"> for {categoryLabel(task.category)}</span></Link>}
      {(canEditTask?.(task) ?? true) && <button className="text-link task-action" type="button" data-action={task.id} data-finding-action={task.category}
        onClick={() => setTaskEditor({ category: task.category, task, opener: task.id })}>Edit follow-up
        <span className="sr-only"> for {categoryLabel(task.category)}</span></button>}
    </>
  }

  const custodySection = import.meta.env.VITE_APP_MODE === 'workspace' && custody && <DeviceCustody asset={asset} canIssue={custody.canIssue} canReturn={custody.canReturn}
    fullRecord={!!fullRecord} loadHistory={fullRecord ? undefined : custody.loadHistory} returnWork={returnWork} onChange={(action) => setCustodyEditor({ action, expected: asset.custody })} />
  const prioritizeCustody = import.meta.env.VITE_APP_MODE === 'workspace' &&
    !selectedFinding && (asset.custody || (!fromMap && custody?.canIssue))

  const statusSummary = <div className="device-status">
        <StatusBadge status={status} />
        <span>{statusDescriptions[status]}</span>
      </div>
  const ownership = !readOnly && <dl className={`detail-grid device-ownership${fromMap ? ' map-device-ownership' : ''}`}>
        <div><dt>{fromMap && <Folder size={14} aria-hidden="true" />}Owner or team</dt><dd>{asset.owner || missingMetadata}</dd></div>
        {workspace && <div><dt>{fromMap && <UserRound size={14} aria-hidden="true" />}Record keeper</dt><dd>{recordAssignee}</dd></div>}
      </dl>
  const SectionHeading = fullRecord ? 'h2' : 'h3'
  const FindingHeading = fullRecord ? 'h3' : 'h4'
  const findingSection = <section className="detail-section"><SectionHeading>Findings and next steps</SectionHeading>
        {focusedResolution && <><div className="device-resolution"><strong>{categoryLabel(focusedResolution.category)}</strong>
          <FindingLifecycle state="resolved" /></div>
          {workspace && <FindingProvenance history={focusedResolution} showActor={!readOnly} />}
        </>}
        {ordered.length > 0 && <ul className="detail-findings">{ordered.map((finding) => {
          const { category } = finding
          const task = paired.get(category)
          const entry = history.find((item) => item.category === category && !item.resolvedAt)
          return <li key={category} className="detail-finding">
            <div className="finding-head"><FindingHeading>{finding.title}</FindingHeading><FindingKind kind={finding.kind} />
              {entry && <FindingLifecycle state={findingHistoryState(entry, today)} />}</div>
            <Evidence asset={asset} finding={finding} />
            <p className="device-next-step"><span className="detail-label">Recommended next step</span>{finding.action}</p>
            {task && <div className="device-follow-up">
              <FollowUpSummary task={task} members={members} today={today} finding={finding} assigneeLabel={followUpAssigneeLabel} />
              {editFollowUp(task)}
            </div>}
            {canCreateTask !== false && (!task || task.status === 'done') && <button className="button quiet task-action" type="button"
              data-action={category} onClick={() => setTaskEditor({ category, opener: category })}><Plus size={15} aria-hidden="true" /> Add follow-up
              <span className="sr-only"> for {finding.title}</span></button>}
          </li>
        })}</ul>}
        {!ordered.length && !focusedResolution && <p className="muted">No active findings. Verify the controls independently.</p>}
      </section>
  const relatedWork = otherTasks.length > 0 && <section className="detail-section"><SectionHeading>Other follow-ups</SectionHeading>
        <ul className="detail-findings">{otherTasks.map((task) => <li key={task.id} className="detail-finding">
          <FindingHeading>{categoryLabel(task.category)}</FindingHeading>
          <FollowUpSummary task={task} members={members} today={today} assigneeLabel={followUpAssigneeLabel}
            finding={findings.find(({ category }) => category === task.category)} />
          {editFollowUp(task)}
        </li>)}</ul>
      </section>
  const provenance = workspace && <EvidenceProvenance label="Evidence provenance" fields={recordFields.map(({ key }) => key)}
    startOpen={!!fullRecord} values={asset} provenance={asset.provenance} showActor={!readOnly} />
  const recordedControls = <section className="detail-section"><div className="record-control-header">
    <SectionHeading>Recorded controls</SectionHeading>{fullRecord && workspace && <p className="meta">Recorded by people · Unverified</p>}
  </div>
    <div className="control-rows">{controls.map(({ key, label }) => <div key={key} className="control-row">
      <StateGlyph state={controlState(asset, key)} /><span className="name">{label}</span><span className="value">{asset[key]}</span>
    </div>)}</div>
    {!fullRecord && provenance}
  </section>
  const archiveControl = import.meta.env.VITE_APP_MODE === 'workspace' && workspace && canDelete !== false && mode !== 'delete' && (isOutstanding(asset.custody)
    ? <p className="meta">Record the device return before archiving.</p>
    : <button className="button quiet archive-action" type="button" data-action="delete" onClick={startArchive}>
      <Trash2 size={15} aria-hidden="true" /> Archive device</button>)

  if (fullRecord) return <Suspense fallback={<h1 tabIndex={-1}>{asset.name}</h1>}>
    <DeviceRecordPage id={asset.id} name={asset.name} type={asset.type} onBack={onClose} navigation={fullRecord.navigation}
      metadata={[!readOnly && asset.assetTag, asset.type, asset.os || 'OS not recorded', 'Reviewed ' + formatDate(asset.reviewed)].filter(Boolean).join(' · ')}
      actions={footer}
      overview={<div className="record-overview">
        <div ref={panel}>
          {!findings.length && statusSummary}
          {recordedControls}{findingSection}
          {provenance && <section className="detail-section">{provenance}</section>}
          {asset.notes && !readOnly && <section className="detail-section"><h2>Notes</h2><p className="notes">{asset.notes}</p></section>}
        </div>
        <aside className="record-summary" aria-label="Device summary">
          <section className="detail-section"><h2>{readOnly ? 'Record summary' : 'Responsibility'}</h2>
            {ownership}
            {asset.updatedAt && <dl className="detail-grid"><div><dt>Last updated</dt>
              <dd><time dateTime={asset.updatedAt}>{formatDate(asset.updatedAt.slice(0, 10))}</time></dd></div></dl>}
          </section>
          {custodySection}
          {archiveControl}
        </aside>
      </div>}
      custody={custodySection && <div className="record-custody" ref={panel}>{custodySection}
        {!readOnly && <p className="muted">Past handoffs and returns are listed under History.</p>}</div>}
      work={!readOnly && (workspace || tasks.length > 0) && <div className="record-work" ref={panel}>{work}{!workspace && relatedWork}
        {!workspace && !otherTasks.length && <p className="muted">Current finding follow-ups appear in Overview.</p>}</div>}
      history={<div ref={panel}>{fullRecord.history}</div>} />
  </Suspense>

  return <ContextPanel docked={docked && !fullRecord} panelKey={asset.id} title={asset.name} subtitle={subtitle}
    lead={<DeviceIcon type={asset.type} size={20} />} onClose={onClose} footer={footer}>
    <div ref={panel} className={workspace ? 'workspace-device-record' : undefined}>
      {onOpenPage && <button type="button" className="text-link record-peek-link" onClick={onOpenPage}>Open device page <ArrowRight size={15} aria-hidden="true" /></button>}
      {statusSummary}{ownership}{prioritizeCustody && custodySection}
      {findingSection}{relatedWork}{!prioritizeCustody && custodySection}
      {import.meta.env.VITE_APP_MODE === 'workspace' && work}
      {recordedControls}
      <section className="detail-section"><h3>Device details</h3>
        <dl className="detail-grid">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {workspace && <p className="meta">The workspace doesn’t discover hostnames or network addresses.</p>}
      </section>
      {fromMap && <section className="detail-section"><h3>Recorded finding history</h3>
        {history.length ? <ul className="map-record-history">{history.map((entry) => {
          const { category, firstRecordedAt, changedAt, resolvedAt } = entry
          const current = findings.some((finding) => finding.category === category)
          return <li key={category}>
            <div className="finding-head"><strong>{categoryLabel(category)}</strong>
              {(resolvedAt || current) && <FindingLifecycle state={findingHistoryState(entry, today)} />}</div>
            <dl className="detail-grid">
              <div><dt>First recorded</dt><dd><time dateTime={firstRecordedAt}>{formatDate(firstRecordedAt.slice(0, 10))}</time></dd></div>
              <div><dt>{resolvedAt ? 'Resolved on' : 'Last recorded change'}</dt>
                <dd><time dateTime={resolvedAt ?? changedAt}>{formatDate((resolvedAt ?? changedAt).slice(0, 10))}</time></dd></div>
            </dl>
          </li>
        })}</ul> : <p className="muted">No finding history is recorded for this device.</p>}
      </section>}
      {asset.notes && <section className="detail-section"><h3>Notes</h3><p className="notes">{asset.notes}</p></section>}
      {archiveControl}
    </div>
  </ContextPanel>
}
