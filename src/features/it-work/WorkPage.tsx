import { Plus, Search, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAppState } from '../../app/AppState'
import type { WorkspaceDataSource } from '../../data/supabase/WorkspaceDataSource'
import { followUpStatuses } from '../../domain/followUps'
import type { WorkspaceRole } from '../../domain/followUps'
import { compareWork, inWorkView, workCategories, workPriorities, workViews } from '../../domain/itWork'
import type { WorkCategory, WorkTicket, WorkView } from '../../domain/itWork'
import { ScrollStrip } from '../../ui/ScrollStrip'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { EmptyState } from '../../ui/EmptyState'
import { ConfirmDialog, Modal } from '../../ui/Modal'
import { FollowUpState } from '../followups/FollowUpSummary'
import { TicketForm } from './TicketForm'
import { WorkspaceCapacity } from './WorkspaceCapacity'
import { TicketDue, WorkTicketDetail } from './WorkTicketDetail'
import './it-work.css'

const pageSize = 20
const primaryViews = ['mine', 'active', 'progress', 'overdue', 'done'] as const
const sortOptions = { priority: 'Priority', due: 'Due soon', updated: 'Last updated', title: 'Ticket title' } as const
type WorkSort = keyof typeof sortOptions

export function WorkPage({ source, role, user }: { source: WorkspaceDataSource; role: WorkspaceRole; user: string }) {
  const { workTickets = [], rows, members, today, openDevice, perform, setMessage, deviceId, findingHistory, loading, loadError } = useAppState()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<WorkTicket>()
  const [deleting, setDeleting] = useState<WorkTicket>()
  const [deviceOpenedFromTicket, setDeviceOpenedFromTicket] = useState<string>()
  const opener = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const paneHeading = useRef<HTMLHeadingElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const paneId = useId()
  const wide = useMediaQuery('(min-width: 1200px)')
  const devices = new Map(rows.map((row) => [row.asset.id, row]))
  const admin = role === 'admin'
  const query = params.get('q') ?? ''
  const assignee = params.get('assignee') ?? ''
  const filterCategory = (Object.keys(workCategories) as WorkCategory[]).find((key) => key === params.get('category'))
  const sort = (Object.keys(sortOptions) as WorkSort[]).find((key) => key === params.get('sort')) ?? 'priority'
  const requestedPage = Math.max(0, (Number.parseInt(params.get('page') ?? '', 10) || 1) - 1)
  const device = params.get('device')
  const createType = params.get('new')
  const category = (Object.keys(workCategories) as WorkCategory[]).find((value) => value === createType)
  const legacy = params.get('status')
  const legacyStatus = followUpStatuses.find((status) => status === legacy)
  const view = (Object.keys(workViews) as WorkView[]).find((value) => value === params.get('view')) ??
    (legacy === 'overdue' ? 'overdue' : legacyStatus === 'done' ? 'done' : legacyStatus === 'in_progress' ? 'progress' : legacyStatus || legacy === 'all' ? 'all' : 'active')
  const selected = workTickets.find(({ id }) => id === params.get('ticket'))
  const selectedDevice = devices.get(selected?.assetId ?? '')
  const historicalFinding = selected?.category && findingHistory.find(({ assetId, category }) =>
    category === selected.category && assetId === (selected.assetId ?? selected.archivedDevice?.id))
  const draft = editing && editing.id === selected?.id ? editing : undefined
  const confirming = deleting && deleting.id === selected?.id ? deleting : undefined
  const restoreRelatedDeviceFocus = !!selected && deviceOpenedFromTicket === selected.id
  const split = wide && !!selected && !deviceId && !category
  const editable = !!selected && (admin || selected.assignedTo === user)

  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus()
  }, [])

  useEffect(() => {
    if (!split) return
    const target = restoreRelatedDeviceFocus ? document.getElementById(`ticket-device-${selected?.id}`) : paneHeading.current
    target?.focus({ preventScroll: true })
  }, [split, selected?.id, restoreRelatedDeviceFocus])

  function change(patch: Record<string, string | null>, replace = false) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace })
  }

  function close() {
    setEditing(undefined)
    setDeleting(undefined)
    setDeviceOpenedFromTicket(undefined)
    change({ new: null, ticket: null }, true)
    requestAnimationFrame(() => {
      const previous = opener.current
      const trigger = previous?.isConnected ? previous : previous?.id ? document.getElementById(previous.id) : null
      const focusTarget = trigger ?? heading.current
      focusTarget?.focus()
    })
  }

  function showTicket(ticket: WorkTicket, trigger: HTMLElement) {
    opener.current = trigger
    setEditing(undefined)
    setDeleting(undefined)
    setDeviceOpenedFromTicket(undefined)
    change({ ticket: ticket.id })
  }

  const directory = new Map(members.map(({ id, displayName }) => [id, displayName]))
  const needle = query.trim().toLocaleLowerCase()
  const scoped = workTickets.filter((ticket) =>
    (!device || ticket.assetId === device || ticket.archivedDevice?.id === device) &&
    (!filterCategory || filterCategory === ticket.workCategory) &&
    (!assignee || (assignee === 'unassigned' ? !ticket.assignedTo : ticket.assignedTo === assignee)) &&
    [ticket.title, ticket.description, devices.get(ticket.assetId ?? '')?.asset.name, ticket.archivedDevice?.name,
      directory.get(ticket.assignedTo ?? ''), workCategories[ticket.workCategory]]
      .some((value) => value?.toLocaleLowerCase().includes(needle)))
  const counts = Object.fromEntries((Object.keys(workViews) as WorkView[]).map((key) =>
    [key, scoped.filter((ticket) => inWorkView(ticket, key, user, today)).length]))
  const matches = scoped.filter((ticket) => legacyStatus ? ticket.status === legacyStatus : inWorkView(ticket, view, user, today))
    .sort((a, b) => {
      const order = sort === 'updated' ? b.updatedAt.localeCompare(a.updatedAt) : sort === 'title' ? a.title.localeCompare(b.title)
        : sort === 'due' ? (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31') : 0
      return order || compareWork(a, b, today)
    })
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(matches.length / pageSize) - 1))
  const visible = matches.slice(page * pageSize, (page + 1) * pageSize)
  const selectedOutside = selected && !visible.some(({ id }) => id === selected.id)
  const closeEditing = () => {
    setEditing(undefined)
    if (wide) requestAnimationFrame(() => editButton.current?.focus({ preventScroll: true }))
  }
  const detail = selected && <WorkTicketDetail key={selected.id} ticket={selected} source={source} members={members} today={today}
    related={selectedDevice} historicalFinding={historicalFinding || undefined} editable={editable} focusDevice={restoreRelatedDeviceFocus}
    onDevice={(event) => {
      if (!selected.assetId) return
      setDeviceOpenedFromTicket(selected.id)
      openDevice(selected.assetId, event.currentTarget, selected.category ?? undefined)
    }}
    onSaveProgress={async (fields) => {
      const error = await perform(() => source.updateWorkTicket(selected, { ...selected, note: '', ...fields }))
      if (!error) setMessage(fields.note !== undefined ? 'Progress note saved.' : 'Ticket status updated.')
      return error
    }} />
  const detailActions = selected && <>
    {admin && selected.category && !selected.archivedDevice && <button ref={deleteButton} className="button danger-quiet" type="button" onClick={() => setDeleting(selected)}>Delete follow-up</button>}
    {!wide && <button className="button secondary" type="button" onClick={close}>Close</button>}
    {editable && <button ref={editButton} className="button primary" type="button"
      data-initial-focus={restoreRelatedDeviceFocus ? undefined : ''} onClick={() => {
        setDeviceOpenedFromTicket(undefined)
        setEditing(selected)
      }}>{selected.status === 'done' ? 'Edit or reopen' : 'Edit ticket'}</button>}
  </>

  function chooseView(next: WorkView) {
    const patch = { view: next, status: null, page: null }
    change(patch)
  }

  return <section className="page page-wide page-it-work">
    <header className="page-header">
      <div><h1 tabIndex={-1} ref={heading}>Work</h1><p>Tickets for devices, security findings and general work.</p></div>
      <button className="button primary" type="button" onClick={(event) => {
        opener.current = event.currentTarget
        change({ new: 'maintenance' })
      }}><Plus size={16} aria-hidden="true" /> New ticket</button>
    </header>
    {admin && <WorkspaceCapacity source={source} />}
    <div className="work-layout" data-split={split ? '' : undefined}>
      <div className="work-queue">
        <ScrollStrip className="register-views" label="Work views" selected={view}>
          {primaryViews.map((key) => <button key={key} type="button" aria-pressed={view === key} onClick={() => chooseView(key)}>
            {workViews[key]}<span className="count">{counts[key]}</span>
          </button>)}
        </ScrollStrip>
        <div className="work-tools">
          <label className="search-field"><span className="sr-only">Search tickets</span><Search size={16} aria-hidden="true" />
            <input className="input" type="search" placeholder="Search tickets" value={query}
              onChange={(event) => change({ q: event.target.value, page: null }, true)} />
          </label>
          <div className="work-filters">
            <label className="field">Assignee
              <select className="select" value={assignee} onChange={(event) => change({ assignee: event.target.value, page: null })}>
                <option value="">Anyone</option><option value="unassigned">Unassigned</option>
                {members.filter(({ role: memberRole }) => memberRole !== 'viewer').map(({ id, displayName }) => <option key={id} value={id}>{displayName}</option>)}
              </select>
            </label>
            <label className="field">Category
              <select className="select" value={filterCategory ?? ''} onChange={(event) => change({ category: event.target.value, page: null })}>
                <option value="">Any category</option>{Object.entries(workCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="field">Sort by
              <select className="select" value={sort} onChange={(event) => change({ sort: event.target.value, page: null })}>
                {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="field">Other views
              <select className="select" value={view === 'all' || view === 'recent' ? view : ''} onChange={(event) => {
                const next = event.target.value
                chooseView(next === 'all' || next === 'recent' ? next : 'active')
              }}><option value="">Primary views</option><option value="all">All work</option><option value="recent">Recently completed</option></select>
            </label>
          </div>
          {device && <button className="button quiet compact" type="button" onClick={() => change({ device: null, page: null })}>
            Clear device filter
          </button>}
        </div>
        <p className="meta work-count" role="status">{matches.length} {matches.length === 1 ? 'ticket' : 'tickets'}
          {device && ` · ${devices.get(device)?.asset.name ?? workTickets.find(({ archivedDevice }) => archivedDevice?.id === device)?.archivedDevice?.name ?? 'Device'}`}
          {split && selectedOutside && ' · Selected ticket is outside this page of results'}
        </p>
        {visible.length ? <table className="work-table" role="table">
          <caption className="sr-only">IT work tickets</caption>
          <thead role="rowgroup"><tr role="row">
            <th scope="col">Ticket</th><th scope="col">Priority</th><th scope="col">Assignee</th><th scope="col">Due</th><th scope="col">Status</th>
          </tr></thead>
          <tbody role="rowgroup">
            {visible.map((ticket) => {
              const related = devices.get(ticket.assetId ?? '')?.asset
              const current = selected?.id === ticket.id
              return <tr key={ticket.id} className="task-row work-row" role="row" data-selected={current ? '' : undefined}>
                <th scope="row" role="rowheader" className="work-cell-title">
                  <button id={`work-ticket-${ticket.id}`} className="work-title" type="button" aria-current={current ? true : undefined}
                    onClick={(event) => showTicket(ticket, event.currentTarget)}>{ticket.title}</button>
                  <div className="work-row-context">{workCategories[ticket.workCategory]}
                    {related && <> · <button className="text-link work-related" type="button" onClick={(event) =>
                      openDevice(related.id, event.currentTarget, ticket.category ?? undefined)}>{related.name}</button></>}
                    {ticket.archivedDevice && <span> · {ticket.archivedDevice.name} (archived)</span>}
                    {ticket.category && <span> · Finding</span>}
                  </div>
                </th>
                <td className="work-cell-priority" role="cell"><span className={ticket.priority === 'high' ? 'work-high' : 'muted'}>
                  {ticket.priority === 'high' && <TriangleAlert size={13} aria-hidden="true" />}{workPriorities[ticket.priority]}<span className="sr-only"> priority</span>
                </span></td>
                <td className="work-cell-assignee" role="cell"><span className="work-mobile-label">Assignee</span>
                  {directory.get(ticket.assignedTo ?? '') ?? (ticket.assignedTo ? 'Unavailable' : 'Unassigned')}</td>
                <td className="work-cell-due" role="cell"><span className="work-mobile-label">Due</span><TicketDue ticket={ticket} today={today} /></td>
                <td className="work-cell-status" role="cell"><FollowUpState task={ticket} /></td>
              </tr>
            })}
          </tbody>
        </table> : loading ? <p role="status">Loading tickets…</p> : !loadError && <EmptyState title={workTickets.length ? 'No matching tickets' : 'No IT work yet'}>
          {workTickets.length ? 'Choose another view or change the search and filters.' : 'Create a ticket for the next setup, repair, or return.'}
        </EmptyState>}
        {matches.length > pageSize && <div className="table-footer">
          <span>Page {page + 1} of {Math.ceil(matches.length / pageSize)}</span>
          <div className="page-actions">
            <button type="button" className="button secondary compact" disabled={!page}
              onClick={() => change({ page: page > 1 ? String(page) : null })}>Previous</button>
            <button type="button" className="button secondary compact" disabled={(page + 1) * pageSize >= matches.length}
              onClick={() => change({ page: String(page + 2) })}>Next</button>
          </div>
        </div>}
      </div>
      {split && selected && <aside className="work-pane" aria-labelledby={paneId} onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close() }
      }}>
        <div className="work-pane-heading"><h2 ref={paneHeading} id={paneId} tabIndex={-1}>{selected.title}</h2>
          <button className="icon-button compact" type="button" aria-label="Close" onClick={close}><X size={17} aria-hidden="true" /></button>
        </div>
        {detail}
        {editable && <footer className="work-pane-actions">{detailActions}</footer>}
      </aside>}
    </div>
    {!deviceId && category && <Modal title="New ticket" onClose={close}>
      <TicketForm category={category} device={devices.has(device ?? '') ? device : null} rows={rows} members={members} admin={admin}
        onCancel={close} onSave={async (fields, finding) => {
          let id: string | undefined
          const error = await perform(async () => { id = await source.createWorkTicket(fields, finding) })
          if (!error && id) {
            setMessage('Ticket created.')
            change({ new: null, ticket: id }, true)
          }
          return error
        }} />
    </Modal>}
    {!deviceId && !category && selected && draft && !confirming && <Modal key="edit-work-ticket" title="Edit ticket" description={selected.title} onClose={closeEditing}>
      <TicketForm ticket={draft} latest={selected} category={draft.workCategory} device={draft.assetId} rows={rows} members={members} admin={admin}
        onSaveStatus={(status) => perform(async () => {
          const saved = await source.updateWorkStatus(draft, status)
          setEditing({ ...draft, status: saved.status, version: saved.version, updatedAt: saved.updatedAt })
        })}
        onCancel={closeEditing} onSave={async (fields) => {
          const error = await perform(() => source.updateWorkTicket(draft, fields))
          if (!error) { closeEditing(); setMessage('Ticket updated.') }
          return error
        }} />
    </Modal>}
    {!wide && !deviceId && !category && selected && !draft && !confirming && <Modal key="view-work-ticket" title={selected.title} onClose={close}>
      {detail}<footer className="modal-footer">{detailActions}</footer>
    </Modal>}
    {!deviceId && !category && confirming && <ConfirmDialog title="Delete follow-up?" description="This removes the finding-linked ticket from the queue. Admins can still read its history in Activity."
      action="Delete follow-up" onClose={() => {
        setDeleting(undefined)
        requestAnimationFrame(() => deleteButton.current?.focus({ preventScroll: true }))
      }} onConfirm={async () => {
        const error = await perform(() => source.deleteFollowUp(confirming.id, confirming.version))
        if (!error) close()
        return error
      }} />}
    {!deviceId && !loading && !loadError && params.has('ticket') && !selected && !category && <ConfirmDialog title="Ticket unavailable"
      description="This ticket could not be found in this workspace." action="Close" danger={false} onClose={close}
      onConfirm={async () => { close(); return undefined }} />}
  </section>
}
