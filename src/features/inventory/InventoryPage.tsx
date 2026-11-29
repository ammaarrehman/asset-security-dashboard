import { ChevronRight, ChevronDown, CircleHelp, Download, Plus, Search, TriangleAlert, Upload } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router'
import { deviceTypes, formatDate } from '../../domain/assets'
import type { ArchivedDevice, DeviceType } from '../../domain/assets'
import { custodyLabel, custodyLabels, isOutstanding } from '../../domain/deviceCustody'
import type { AssetView } from '../../domain/insights'
import type { Member } from '../../domain/followUps'
import { categories, reviewFilters, reviewLabels, reviewState } from '../../domain/security'
import type { Category, ReviewFilter, SecurityStatus } from '../../domain/security'
import { ControlLegend, ControlStrip, DeviceIcon, FindingTag } from '../../ui/Badges'
import { ActionMenu } from '../../ui/Menu'
import { Toggletip } from '../../ui/Toggletip'
import { ScrollStrip } from '../../ui/ScrollStrip'
import { EmptyState } from '../../ui/EmptyState'
import type { WorkTicket } from '../../domain/itWork'
import './inventory-register.css'

export type StatusFilter = SecurityStatus | 'all'
export type InventoryFilters = {
  archived: boolean
  page: number
  type: DeviceType | 'all'
  team: string
  finding: Category | 'all'
  status: StatusFilter
  query: string
  review: ReviewFilter
  sort: 'all' | 'name' | 'review'
  assignee: string
  custody: 'all' | 'outstanding' | 'return_requested' | 'returned' | 'unrecorded'
}
const perPage = 20

export function InventoryPage({ rows, filters, assignment, today, selectedId, onFilters, onAdd, onImport, onExport, onSelect, onOpenPage, reviewWindow, limited, workspace, tickets, archives }: {
  rows: AssetView[]
  tickets?: WorkTicket[]
  archives?: { data?: ArchivedDevice[]; loading: boolean; error: boolean; retry: () => void }
  filters: InventoryFilters
  assignment?: { user: string; members: readonly Member[] }
  today: string
  selectedId?: string
  /** Status changes are history entries; typing in the search replaces the current entry. */
  onFilters: (patch: Partial<InventoryFilters>) => void
  reviewWindow?: number
  limited?: boolean
  workspace?: boolean
  onAdd?: () => void
  onImport?: () => void
  onExport?: () => void
  onSelect: (id: string, trigger?: HTMLElement, order?: string[]) => void
  onOpenPage: (id: string, trigger?: HTMLElement, order?: string[]) => void
}) {
  const { status, query, review, sort, assignee, custody, type, team, finding, archived } = filters
  const showCustody = import.meta.env.VITE_APP_MODE === 'workspace' && workspace
  const needle = query.trim().toLowerCase()
  const people = new Map(assignment?.members.map(({ id, displayName }) => [id, displayName]))
  const assignedTo = assignee === 'me' ? assignment?.user : assignee
  const teams = limited ? [] : [...new Set(rows.map(({ asset }) => asset.owner).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const matches = rows.filter(({ asset, status: recorded, findings }) =>
    (type === 'all' || type === asset.type) &&
    (!team || team === asset.owner) &&
    (finding === 'all' || findings.some(({ category }) => category === finding)) &&
    (status === 'all' || recorded === status) &&
    (review === 'all' || reviewState(asset.reviewed, today, reviewWindow) === review) &&
    (assignee === 'all' || (assignee === 'unassigned' ? !asset.assignedTo : asset.assignedTo === assignedTo)) &&
    (!showCustody || custody === 'all' || (custody === 'outstanding' ? isOutstanding(asset.custody) : custody === (asset.custody?.status ?? 'unrecorded'))) &&
    [asset.name, asset.type, asset.os, ...(limited ? [] : [asset.owner, asset.notes, people.get(asset.assignedTo ?? '') ?? '',
      ...(showCustody ? [asset.assetTag ?? '', asset.custody?.holder ?? ''] : [])])]
      .some((value) => value.toLowerCase().includes(needle)))
  if (sort === 'name') matches.sort((a, b) => a.asset.name.localeCompare(b.asset.name))
  if (sort === 'review') {
    const order = (date: string) => date && date <= today ? date : '9999-12-31'
    matches.sort((a, b) => order(a.asset.reviewed).localeCompare(order(b.asset.reviewed)) || a.asset.name.localeCompare(b.asset.name))
  }
  const deviceOrder = () => matches.map(({ asset }) => asset.id)
  const past = (archives?.data ?? []).filter((device) =>
    (type === 'all' || device.type === type) && [device.name, device.type].some((value) => value.toLowerCase().includes(needle)))
  const displayCount = archived ? past.length : matches.length
  const inventoryCount = archived ? archives?.data?.length ?? 0 : rows.length
  const hasCollection = rows.length > 0 || archived
  const visibleControls = archived ? inventoryCount > 0 || !!query || type !== 'all' : rows.length > 0
  const search = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
  }, [])
  const page = Math.min(filters.page, Math.max(0, Math.ceil(displayCount / perPage) - 1))
  const first = page * perPage
  const end = Math.min(first + perPage, displayCount)
  const filtered = !!(query || type !== 'all' || (!archived && (status !== 'all' || review !== 'all' || assignee !== 'all' ||
    !!team || finding !== 'all' || (showCustody && custody !== 'all'))))
  // Saved status views keep the selected keeper scope, including links from Home's Mine view.
  const scopedRows = assignee === 'all' || assignee === 'unassigned' ? rows
    : rows.filter(({ asset }) => asset.assignedTo === assignedTo)
  const saved = [
    { id: 'all', label: 'All', count: scopedRows.length, patch: {} },
    { id: 'gaps', label: 'With gaps', count: scopedRows.filter((row) => row.status === 'attention').length, patch: { status: 'attention' } },
    { id: 'verify', label: 'To verify', count: scopedRows.filter((row) => row.status === 'unknown').length, patch: { status: 'unknown' } },
    { id: 'clear', label: 'No gaps recorded', count: scopedRows.filter((row) => row.status === 'healthy').length, patch: { status: 'healthy' } },
    { id: 'overdue', label: 'Review overdue', count: scopedRows.filter(({ asset }) => reviewState(asset.reviewed, today, reviewWindow) === 'overdue').length, patch: { review: 'overdue' } },
    ...(assignment ? [{ id: 'unassigned', label: 'No keeper', count: rows.filter(({ asset }) => !asset.assignedTo).length, patch: { assignee: 'unassigned' } }] : []),
    ...(showCustody ? [
      { id: 'issued', label: 'Issued', count: scopedRows.filter(({ asset }) => isOutstanding(asset.custody)).length, patch: { custody: 'outstanding' as const } },
      { id: 'archived', label: 'Archived', count: archives?.data?.length, patch: { archived: true } },
    ] : []),
  ] satisfies { id: string; label: string; count?: number; patch: Partial<InventoryFilters> }[]
  const view = archived ? 'archived' : status === 'attention' ? 'gaps' : status === 'unknown' ? 'verify' : status === 'healthy' ? 'clear'
    : review === 'overdue' ? 'overdue' : assignee === 'unassigned' ? 'unassigned' : custody === 'outstanding' ? 'issued' : 'all'

  function change(patch: Partial<InventoryFilters>) {
    onFilters({ ...patch, page: 0 })
  }
  function clear() {
    change({ status: 'all', query: '', review: 'all', assignee: 'all', custody: 'all', type: 'all', team: '', finding: 'all', sort: 'all' })
    search.current?.focus()
  }

  return <div className="page page-wide page-inventory" data-workspace-inventory={workspace ? '' : undefined}>
    <div className="page-header">
      <div><h1 tabIndex={-1} ref={heading}>Devices</h1><p>{showCustody
        ? (limited ? 'Devices, custody status, and recorded security controls.' : 'Track your devices, who’s holding them, and their recorded security controls.')
        : 'Every device, its owner, and the controls recorded for it.'}</p></div>
      {rows.length > 0 && <div className="page-actions">
        <span className="wide-only page-actions">
          {onImport && <button className="button secondary" type="button" onClick={onImport}><Upload size={16} aria-hidden="true" /> Import CSV</button>}
          {onExport && <button className="button secondary" type="button" onClick={onExport} disabled={!rows.length}><Download size={16} aria-hidden="true" /> Export CSV</button>}
        </span>
        {(onImport || onExport) && <span className="narrow-only">
          <ActionMenu label="CSV actions" icon={<ChevronDown size={15} aria-hidden="true" />} buttonClass="button secondary compact" items={[
            ...(onImport ? [{ label: 'Import CSV', icon: <Upload size={15} aria-hidden="true" />, onSelect: onImport }] : []),
            ...(onExport ? [{ label: 'Export CSV', icon: <Download size={15} aria-hidden="true" />, onSelect: onExport, disabled: !rows.length }] : []),
          ]} />
        </span>}
        {onAdd && <button className="button primary" type="button" onClick={onAdd}><Plus size={16} aria-hidden="true" /> <span className="label-collapse">Add device</span></button>}
      </div>}
    </div>
    <section aria-label="Device inventory">
      {(rows.length > 0 || showCustody) && <ScrollStrip className="register-views" label="Security status filter" selected={view}>
        {saved.map(({ id, label, count, patch }) => <button key={id} type="button" aria-pressed={view === id}
          onClick={() => change({ status: 'all', review: 'all', assignee: archived || id === 'archived' || assignee === 'unassigned' ? 'all' : assignee,
            custody: 'all', archived: false, ...patch })}>
          {label}{count !== undefined && <span className="count">{count}</span>}
        </button>)}
      </ScrollStrip>}
      {visibleControls && <div className="toolbar">
        <label className="search-field"><span className="sr-only">Search devices</span><Search size={16} aria-hidden="true" />
          <input id="device-register-search" ref={search} className="input" type="search" placeholder={limited ? 'Search name, type, or OS' :
            showCustody ? 'Search name, tag, or holder' : 'Search name, OS, owner, notes'} value={query}
            onChange={(event) => change({ query: event.target.value })} />
        </label>
        {!archived && <div className="inventory-refinements">
          <label className="inventory-filter"><span className="sr-only">Review state</span>
            <select className="select" value={review} onChange={(event) => change({ review: event.target.value as ReviewFilter })}>
              {reviewFilters.map((value) => <option key={value} value={value}>{value === 'all' ? 'Any review' : reviewLabels[value]}</option>)}
            </select>
          </label>
          {assignment && <label className="inventory-filter inventory-keeper"><span>Record keeper</span>
            <select className="select" value={assignee} onChange={(event) => change({ assignee: event.target.value })}>
              <option value="all">Any keeper</option>
              <option value="me">Kept by me</option>
              <option value="unassigned">Unassigned</option>
              {assignment.members.filter(({ role }) => role !== 'viewer').map(({ id, displayName }) =>
                <option key={id} value={id}>{displayName}</option>)}
            </select>
          </label>}
          {showCustody && <label className="inventory-filter"><span className="sr-only">Device custody</span>
            <select className="select" value={custody} onChange={(event) => change({ custody: event.target.value as InventoryFilters['custody'] })}>
              <option value="all">Any custody</option>
              <option value="outstanding">Outstanding</option>
              {(['return_requested', 'returned', 'unrecorded'] as const).map((value) =>
                <option key={value} value={value}>{custodyLabels[value]}</option>)}
            </select>
          </label>}
          <label className="inventory-filter"><span className="sr-only">Sort devices</span>
            <select className="select" value={sort} onChange={(event) => change({ sort: event.target.value as InventoryFilters['sort'] })}>
              <option value="all">Default order</option>
              <option value="name">Name A–Z</option>
              <option value="review">Oldest review</option>
            </select>
          </label>
        </div>}
        <details className="inventory-more">
          <summary>More filters{(type !== 'all' || !!team || finding !== 'all') && <span className="sr-only">, filters applied</span>}</summary>
          <div className="inventory-extra-filters">
            <label className="field">Device type<select aria-label="Device type" className="select" value={type}
              onChange={(event) => change({ type: event.target.value as InventoryFilters['type'] })}>
              <option value="all">All types</option>{deviceTypes.map((item) => <option key={item}>{item}</option>)}
            </select></label>
            {!archived && !limited && <label className="field">Team<select aria-label="Team" className="select" value={team} onChange={(event) => change({ team: event.target.value })}>
              <option value="">All teams</option>{teams.map((item) => <option key={item}>{item}</option>)}
            </select></label>}
            {!archived && <label className="field">Finding<select aria-label="Finding" className="select" value={finding}
              onChange={(event) => change({ finding: event.target.value as InventoryFilters['finding'] })}>
              <option value="all">Any finding</option>{categories.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select></label>}
          </div>
        </details>
        {filtered && displayCount > 0 && <button className="button quiet compact clear-filters" type="button" onClick={clear}>Clear filters</button>}
      </div>}
      {archived && archives?.loading ? <p role="status">Loading archived devices…</p>
        : archived && archives?.error ? <div className="notice" role="alert">Archived devices could not be loaded.
          <button type="button" className="button secondary compact" onClick={archives.retry}>Try again</button>
        </div>
        : archived && past.length ? <table className="archived-device-table">
          <caption className="sr-only">Archived device references</caption>
          <thead><tr><th scope="col">Device</th><th scope="col">Type</th><th scope="col">Archived</th></tr></thead>
          <tbody>{past.slice(first, end).map((device) => <tr key={device.id}>
            <th scope="row"><button id={`archived-device-${device.id}`} className="device-link" type="button"
              onClick={(event) => onOpenPage(device.id, event.currentTarget)}>{device.name}</button></th>
            <td>{device.type}</td><td><time dateTime={device.archivedAt}>{formatDate(device.archivedAt.slice(0, 10))}</time></td>
          </tr>)}</tbody>
        </table>
        : !archived && matches.length ? <AssetTable workspace={showCustody} limited={limited} reviewWindow={reviewWindow} rows={matches.slice(first, end)}
          selectedId={selectedId} people={people} tickets={tickets} onSelect={(id, trigger) => onSelect(id, trigger, deviceOrder())} onOpenPage={(id, trigger) => onOpenPage(id, trigger, deviceOrder())} />
        : <EmptyState title={filtered ? 'No matching devices' : archived ? 'No archived devices' : 'No devices yet'}
          action={filtered ? <button className="button secondary" type="button" onClick={clear}>Clear filters</button> :
            !archived && onAdd && <div className="page-actions">
              <button className="button primary" type="button" onClick={onAdd}><Plus size={16} aria-hidden="true" /> Add a device</button>
              {onImport && <button className="button secondary" type="button" onClick={onImport}><Upload size={16} aria-hidden="true" /> Import CSV</button>}
            </div>}>
          {filtered ? 'Try a different search or clear the filters.' : archived ? 'Archived device references and historical findings appear here.' :
            onAdd ? 'Start with one device or import your existing device list.' : 'Device records will appear here once they’re added to the workspace.'}
        </EmptyState>}
      {hasCollection && (!archived || (!archives?.loading && !archives?.error)) && <div className="table-footer">
        <p role="status">{displayCount ? `Showing ${first + 1}–${end} of ${displayCount} devices` : '0 devices'}{displayCount !== inventoryCount ? ` (${inventoryCount} in inventory)` : ''}</p>
        {displayCount > perPage && <div className="page-actions">
          <button className="button secondary compact" type="button" disabled={!page} onClick={() => onFilters({ page: page - 1 })}>Previous</button>
          <button className="button secondary compact" type="button" disabled={end === displayCount} onClick={() => onFilters({ page: page + 1 })}>Next</button>
        </div>}
      </div>}
    </section>
  </div>
}

/** Table semantics are set explicitly because phones restyle rows as stacked records. */
export function AssetTable({ rows, selectedId, onSelect, onOpenPage, limited, reviewWindow = 90, workspace, people, tickets }: {
  rows: AssetView[]; limited?: boolean; reviewWindow?: number; selectedId?: string; workspace?: boolean
  onSelect: (id: string, trigger?: HTMLElement) => void
  onOpenPage: (id: string, trigger?: HTMLElement) => void
  people: ReadonlyMap<string, string>; tickets?: WorkTicket[]
}) {
  const workCounts = new Map<string, number>()
  for (const ticket of tickets ?? []) {
    if (ticket.assetId && ticket.status !== 'done') workCounts.set(ticket.assetId, (workCounts.get(ticket.assetId) ?? 0) + 1)
  }
  return <div className="table-scroll" role="region" aria-label="Asset table" tabIndex={0}>
    <table className="data-table" role="table">
      <caption className="sr-only">{workspace ? 'Devices, custody, recorded controls, and status' : 'Devices, recorded controls, and status'}</caption>
      <thead role="rowgroup"><tr role="row">
        <th role="columnheader" scope="col">Device</th>
        <th role="columnheader" scope="col">Recorded condition</th>
        <th role="columnheader" scope="col">
          <span className="head-with-tip">Controls<span className="sr-only">: endpoint protection, patch status, backup status</span>
            <Toggletip label="What the control marks mean"><ControlLegend /></Toggletip></span>
        </th>
        {!limited && <th role="columnheader" scope="col" className="col-owner">Owner or team</th>}
        <th role="columnheader" scope="col" className="num"><span className="head-with-tip">Last reviewed
          <Toggletip label="What the review marks mean">
            <ul className="legend-key">
              <li><TriangleAlert size={14} aria-hidden="true" className="tip-gap" /> The last review was more than {reviewWindow} days ago (recorded gap).</li>
              <li><CircleHelp size={14} aria-hidden="true" className="tip-unknown" /> No review date is recorded, or it is in the future (needs verification).</li>
            </ul>
          </Toggletip></span></th>
        {workspace && !limited && <th role="columnheader" scope="col" className="col-keeper">Record keeper</th>}
        {workspace && <th role="columnheader" scope="col" className="col-custody">Custody</th>}
        {workspace && !limited && <th role="columnheader" scope="col" className="col-work">Work</th>}
      </tr></thead>
      <tbody role="rowgroup">
        {rows.map(({ asset, status, findings }) => {
          const review = findings.find(({ category }) => category === 'review')
          const lead = findings.find(({ kind }) => kind === 'gap') ?? findings[0]
          const activeWork = workCounts.get(asset.id) ?? 0
          return <tr role="row" key={asset.id} data-selected={asset.id === selectedId ? '' : undefined}
            onClick={(event) => {
              if (!(event.target as Element).closest('button, a')) {
                onSelect(asset.id, event.currentTarget.querySelector<HTMLButtonElement>('.device-link') ?? undefined)
              }
            }}>
            <th role="rowheader" scope="row" className={workspace ? 'col-device with-custody' : 'col-device'}>
              <span className="device-cell"><DeviceIcon type={asset.type} />
                <button id={`device-peek-${asset.id}`} type="button" className="device-link" aria-current={asset.id === selectedId ? true : undefined}
                  onClick={(event) => onSelect(asset.id, event.currentTarget)}>{asset.name}</button>
                <Link id={`device-page-${asset.id}`} to={`/devices/${encodeURIComponent(asset.id)}`} className="icon-button compact device-page-link"
                  aria-label={`Open device page for ${asset.name}`} onClick={(event) => {
                    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                    event.preventDefault()
                    onOpenPage(asset.id, event.currentTarget)
                  }}>
                  <ChevronRight size={15} aria-hidden="true" />
                </Link></span>
              <span className="device-cell-meta">{[asset.type, !limited && asset.assetTag, asset.os].filter(Boolean).join(' · ')}</span>
            </th>
            <td role="cell" className="col-status"><span className="device-condition" data-status={status}>
              {lead ? <FindingTag finding={lead} /> : <span>No gaps recorded</span>}
              {findings.length > 1 && <span className="meta"><span aria-hidden="true">+{findings.length - 1}</span>
                <span className="sr-only">{findings.length - 1} more findings</span></span>}
            </span></td>
            <td role="cell" className="col-controls"><span className="cell-label" aria-hidden="true">Controls</span><ControlStrip asset={asset} /></td>
            {!limited && <td role="cell" className="col-owner">{asset.owner || <span className="meta">Not recorded</span>}</td>}
            <td role="cell" className="col-reviewed num">
              <span className="cell-label" aria-hidden="true">Last reviewed</span>
              <span className={review ? `reviewed-cell ${review.kind}` : 'reviewed-cell'}>
                {review && (review.kind === 'gap' ? <TriangleAlert size={13} aria-hidden="true" /> : <CircleHelp size={13} aria-hidden="true" />)}
                {formatDate(asset.reviewed)}{review && <span className="sr-only"> ({review.title})</span>}
              </span>
            </td>
            {workspace && !limited && <td role="cell" className="col-keeper">{people.get(asset.assignedTo ?? '') ?? (asset.assignedTo ? 'Unavailable' : 'Unassigned')}</td>}
            {workspace && <td role="cell" className="col-custody">{asset.custody ? <span>
              <strong>{custodyLabel(asset.custody)}</strong>{!limited && asset.custody.holder && <span className="device-holder">{asset.custody.holder}</span>}
            </span> : <span className="meta"><span aria-hidden="true">—</span><span className="sr-only">No handoff recorded</span></span>}</td>}
            {workspace && !limited && <td role="cell" className="col-work">{activeWork ? `${activeWork} open` : <span className="meta">—</span>}</td>}
          </tr>
        })}
      </tbody>
    </table>
  </div>
}
