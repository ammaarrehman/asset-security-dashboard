import { useInfiniteQuery } from '@tanstack/react-query'
import { ChevronRight, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAppState } from '../../app/AppState'
import type { Json } from '../../data/supabase/database.types'
import { DataError } from '../../data/DataSource'
import type { WorkspaceDataSource } from '../../data/supabase/WorkspaceDataSource'
import { EmptyState } from '../../ui/EmptyState'
import { CustodyHistory } from '../assets/DeviceCustody'
import { WorkActivity } from '../it-work/WorkActivity'
import { followUpLabels } from '../../domain/followUps'
import type { Member } from '../../domain/followUps'
import { workCategories, workPriorities } from '../../domain/itWork'
import { categories } from '../../domain/security'
import { formatDate, validDate } from '../../domain/assets'
import './activity.css'

type AuditPageResult = Awaited<ReturnType<WorkspaceDataSource['auditPage']>>
type AuditRow = AuditPageResult['rows'][number]

const entities: Record<string, string> = {
  organizations: 'Organization', assets: 'Device', memberships: 'Member', follow_ups: 'Follow-up', invitations: 'Invitation',
}
const kinds = { record: 'Record', work: 'Work', custody: 'Custody', member: 'Member & access' } as const
const auditKinds: Record<string, keyof typeof kinds> = {
  follow_ups: 'work', device_custody: 'custody', memberships: 'member', invitations: 'member',
}
const actions: Record<string, string> = { insert: 'added', update: 'updated', delete: 'removed', archive: 'archived' }
const fields: Record<string, string> = {
  name: 'Name', type: 'Device type', endpoint: 'Endpoint protection', patch: 'Patch status', backup: 'Backup', reviewed: 'Review date',
  os: 'Operating system', owner: 'Owner', assigned_to: 'Assignee', notes: 'Device notes', note: 'Progress note',
  status: 'Status', due_on: 'Due date', category: 'Finding category', role: 'Role', review_window_days: 'Review window',
  expires_at: 'Expiry', accepted_at: 'Accepted', revoked_at: 'Revoked', asset_tag: 'Asset tag',
  custody_date: 'Effective date',
  archived_asset_id: 'Archived device', asset_id: 'Related device', work_category: 'Work category',
  title: 'Ticket title', description: 'Ticket description', priority: 'Priority',
}
const fieldValues: Record<string, Readonly<Record<string, string>>> = {
  status: followUpLabels, work_category: workCategories, priority: workPriorities,
  category: Object.fromEntries(categories.map(({ key, label }) => [key, label])),
}
const dateFields = new Set(['due_on', 'custody_date', 'reviewed'])
const custodyEvents: Record<string, string> = {
  issued: 'Device handed off', return_requested: 'Device return requested', returned: 'Device returned',
}

const formatAuditTime = (time: string) => new Date(time).toISOString().slice(0, 19).replace('T', ' · ') + ' UTC'

function valueLabel(field: string, value: Json | undefined, assignees: ReadonlyMap<string, string>) {
  if (value == null || value === '') return field === 'assigned_to' ? 'Unassigned' : 'None'
  if (typeof value === 'number') return String(value)
  if (typeof value !== 'string') return 'Recorded'
  if (field === 'assigned_to') return assignees.get(value) ?? `Member ${value.slice(-8)}`
  if (dateFields.has(field) && validDate(value)) return formatDate(value)
  const label = fieldValues[field]?.[value]
  if (typeof label === 'string') return label
  if (/^[0-9a-f-]{36}$/.test(value)) return value.slice(0, 8)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:/.test(value) && Number.isFinite(Date.parse(value))) return formatAuditTime(value)
  return value
}

function eventLabel(row: AuditRow, generalTicket: boolean) {
  if (row.entity_type === 'device_custody') return custodyEvents[row.action] ?? 'Device custody changed'
  const entity = generalTicket ? 'Ticket' : entities[row.entity_type] ?? 'Record'
  if (row.entity_type === 'invitations' && row.action === 'insert') return 'Invitation created'
  if (row.entity_type === 'invitations' && row.action === 'update' && row.changes && typeof row.changes === 'object' && !Array.isArray(row.changes)) {
    if (row.changes.revoked_at) return 'Invitation revoked'
    if (row.changes.accepted_at) return 'Invitation accepted'
  }
  return `${entity} ${actions[row.action] ?? 'changed'}`
}

function eventDevice(row: AuditRow) {
  if (row.entity_type === 'assets' || row.entity_type === 'device_custody') return row.entity_id
  if (row.entity_type !== 'follow_ups' || !row.changes || typeof row.changes !== 'object' || Array.isArray(row.changes)) return undefined
  for (const key of ['archived_asset_id', 'asset_id']) {
    const field = row.changes[key]
    if (!field || typeof field !== 'object' || Array.isArray(field)) continue
    const id = row.action === 'delete' ? field.from : field.to
    if (typeof id === 'string') return id
  }
}

function actorLabel(row: AuditRow) {
  return row.actor_label ?? (row.actor_id ? `Account ${row.actor_id.slice(0, 8)}` : 'System')
}

export function AuditPage({ source }: { source: WorkspaceDataSource }) {
  const { members, rows: devices, workTickets = [] } = useAppState()
  const [params, setParams] = useSearchParams()
  const resultCount = useRef<HTMLParagraphElement>(null)
  const search = params.get('q') ?? ''
  const kind = params.get('kind') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const invalidRange = validDate(from) && validDate(to) && from > to
  const filtered = !!(search.trim() || kind || from || to)
  const assignees = new Map(members.map(({ id, displayName }) => [id, displayName]))
  const tickets = new Map(workTickets.map((ticket) => [ticket.id, ticket]))
  const query = useInfiniteQuery({
    queryKey: ['workspace-audit'], initialPageParam: null as AuditPageResult['next'],
    queryFn: ({ pageParam }) => source.auditPage(pageParam), getNextPageParam: (page) => page.next ?? undefined,
  })
  const denied = query.error instanceof DataError && ['forbidden', 'unauthenticated'].includes(query.error.code)
  const rows = denied ? [] : query.data?.pages.flatMap(({ rows }) => rows) ?? []
  const archived = new Set(rows.filter((row) => row.entity_type === 'assets' && row.action === 'archive').map(({ entity_id }) => entity_id))
  const active = new Map(devices.map(({ asset }) => [asset.id, asset.name]))
  const needle = search.trim().toLocaleLowerCase()
  const matching = rows.flatMap((row) => {
    const utc = new Date(row.at).toISOString()
    const date = utc.slice(0, 10)
    const eventKind = auditKinds[row.entity_type] ?? 'record'
    if (invalidRange || (kind && eventKind !== kind) || (validDate(from) && date < from) || (validDate(to) && date > to)) return []
    const ticket = row.entity_type === 'follow_ups' ? tickets.get(row.entity_id) : undefined
    const currentDevice = ticket?.assetId ?? ticket?.archivedDevice?.id
    const currentDeviceName = currentDevice ? active.get(currentDevice) ?? ticket?.archivedDevice?.name : undefined
    const deviceId = eventDevice(row) ?? (row.entity_label === currentDeviceName ? currentDevice : undefined)
    const deviceName = deviceId ? active.get(deviceId) ?? (deviceId === currentDevice ? currentDeviceName : undefined) : undefined
    const generalTicket = !!ticket && !ticket.category
    const label = eventLabel(row, generalTicket)
    const subject = row.entity_label ?? (generalTicket ? 'Ticket' : entities[row.entity_type] ?? 'Record')
    const actor = actorLabel(row)
    if (needle && ![row.entity_label, row.entity_id, actor, deviceName, ticket?.title, label]
      .some((value) => value?.toLocaleLowerCase().includes(needle))) return []
    const availableDevice = deviceId && (active.has(deviceId) || archived.has(deviceId) || ticket?.archivedDevice?.id === deviceId) ? deviceId : undefined
    return [{ row, date, eventKind, label, subject, actor, ticket, availableDevice, time: utc.slice(11, 19) }]
  })
  const days = new Map<string, typeof matching>()
  for (const event of matching) {
    const day = days.get(event.date)
    if (day) day.push(event)
    else days.set(event.date, [event])
  }

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return <div className="page audit-page">
    <div className="page-header"><div><h1 tabIndex={-1}>Activity</h1><p>Recorded changes to devices, work and access. Times are shown in UTC.</p></div></div>
    {!denied && <div className="activity-filters" role="group" aria-label="Activity filters">
      <label className="field activity-search">Search activity
        <span className="search-field"><Search size={16} aria-hidden="true" />
          <input className="input" type="search" placeholder="Device, ticket or person" value={search} onChange={(event) => updateFilter('q', event.target.value)} />
        </span>
      </label>
      <label className="field">Event type
        <select className="select" value={kind} onChange={(event) => updateFilter('kind', event.target.value)}>
          <option value="">All types</option>
          {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="field">From date
        <input className="input" type="date" value={from} onChange={(event) => updateFilter('from', event.target.value)} />
      </label>
      <label className="field">To date
        <input className="input" type="date" value={to} onChange={(event) => updateFilter('to', event.target.value)} />
      </label>
      {filtered && <button className="button quiet compact" type="button" onClick={() => {
        const next = new URLSearchParams(params)
        for (const key of ['q', 'kind', 'from', 'to']) next.delete(key)
        setParams(next, { replace: true })
      }}>Clear filters</button>}
    </div>}
    {invalidRange && <p className="field-error" role="alert">The end date must be on or after the start date.</p>}
    {query.isPending && <p role="status">Loading audit history…</p>}
    {query.isError && <div className="notice" role="alert"><p>{denied ? 'Audit access is no longer available.' : 'Audit history could not be loaded.'}</p>
      {!denied && <button type="button" className="button secondary compact" onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}>Try again</button>}
    </div>}
    {!query.isError && !query.isPending && !rows.length && <EmptyState title="No audit history yet">Changes will appear here when they are recorded.</EmptyState>}
    {!!rows.length && !invalidRange && <p className="activity-count meta" role="status" ref={resultCount} tabIndex={-1}>
      Showing {matching.length} of {rows.length} loaded {rows.length === 1 ? 'entry' : 'entries'}.
      {query.hasNextPage && ' Older entries are available.'}
    </p>}
    {!!rows.length && !matching.length && !invalidRange && <EmptyState title="No matching entries">
      {query.hasNextPage ? 'Change the filters or load older entries to search earlier history.' : 'Change the filters to see more entries.'}
    </EmptyState>}
    {!!matching.length && <section className="activity-days" aria-label="Audit entries">
      {[...days].map(([date, entries]) => <section className="activity-day" key={date} aria-labelledby={`activity-${date}`}>
        <h2 id={`activity-${date}`}><time dateTime={date}>{formatDate(date)}</time></h2>
        <ol role="list">
          {entries.map(({ row, eventKind, label, subject, actor, ticket, availableDevice, time }) => <li key={row.id} className="audit-entry">
            <time className="activity-time" dateTime={row.at}>{time}</time>
            <span className="activity-kind">{kinds[eventKind]}</span>
            <div className="activity-event">
              <div className="audit-heading"><h3>{label}</h3><span className="activity-actor">By {actor}</span></div>
              <div className="activity-subject">
                <span><strong>{subject}</strong> · {row.entity_id.slice(0, 8)}</span>
                {ticket && <Link className="text-link activity-link" to={`/work?ticket=${encodeURIComponent(ticket.id)}`}>
                  {row.entity_label === ticket.title ? 'Open ticket' : ticket.title}<ChevronRight size={14} aria-hidden="true" />
                </Link>}
                {availableDevice && <Link className="text-link activity-link" to={`/devices/${encodeURIComponent(availableDevice)}`}>
                  Open device record<ChevronRight size={14} aria-hidden="true" />
                </Link>}
              </div>
              <dl className="audit-changes">{Object.entries(row.changes ?? {}).map(([key, data]) => {
                if (!fields[key] || !data || typeof data !== 'object' || Array.isArray(data) ||
                  (data.changed !== true && data.from == null && data.to == null)) return null
                const label = (value: Json | undefined) => valueLabel(key, value, assignees)
                const field = key === 'assigned_to' && row.entity_type === 'assets' ? 'Record keeper' : fields[key]
                return <div key={key}><dt>{field}</dt><dd>{data.changed === true ? 'Changed' : row.action === 'insert' || row.entity_type === 'device_custody'
                  ? label(data.to) : row.action === 'delete' || row.action === 'archive'
                    ? label(data.from) : <>{label(data.from)} <span aria-label="changed to">→</span> {label(data.to)}</>}</dd></div>
              })}</dl>
              {row.entity_type === 'assets' && row.action === 'archive' &&
                <CustodyHistory assetId={row.entity_id} load={(assetId, before) => source.custodyHistory(assetId, before)} />}
              {row.entity_type === 'follow_ups' && row.action === 'delete' &&
                <RemovedFollowUpHistory id={row.entity_id} source={source} members={members} />}
            </div>
          </li>)}
        </ol>
      </section>)}
    </section>}
    {query.hasNextPage && !query.isError && <div className="table-footer">
      <button className="button secondary" type="button" aria-disabled={query.isFetchingNextPage} onClick={async (event) => {
        if (query.isFetchingNextPage) return
        const button = event.currentTarget
        const next = await query.fetchNextPage()
        if (!next.hasNextPage && document.activeElement === button) resultCount.current?.focus({ preventScroll: true })
      }}>
        {query.isFetchingNextPage ? 'Loading older entries…' : 'Show older entries'}</button>
    </div>}
  </div>
}

function RemovedFollowUpHistory({ id, source, members }: { id: string; source: WorkspaceDataSource; members: readonly Member[] }) {
  const [open, setOpen] = useState(false)
  return <details className="evidence-provenance" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Ticket activity history</summary>
    {open && <WorkActivity id={id} source={source} members={members} heading={false} />}
  </details>
}
