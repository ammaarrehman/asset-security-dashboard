import { ChevronDown, Search } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { dateDaysAgo, formatDate } from '../../domain/assets'
import type { Asset } from '../../domain/assets'
import { findingHistoryKey, findingHistoryState, historyLabels } from '../../domain/findingHistory'
import type { FindingHistory, HistoryState } from '../../domain/findingHistory'
import { categoryLabel, relatedFollowUp } from '../../domain/followUps'
import type { FollowUp, Member } from '../../domain/followUps'
import { categoryRules, findingSources, nextSteps, rankFollowUps, recordFields } from '../../domain/insights'
import type { WorkTicket } from '../../domain/itWork'
import type { AssetView, RecordKey } from '../../domain/insights'
import { categories } from '../../domain/security'
import type { Category, Finding } from '../../domain/security'
import { DeviceIcon, Evidence, FindingLifecycle } from '../../ui/Badges'
import { EvidenceProvenance, FindingProvenance } from '../assets/EvidenceProvenance'
import { ScrollStrip } from '../../ui/ScrollStrip'
import { EmptyState } from '../../ui/EmptyState'
import { FollowUpState } from '../followups/FollowUpSummary'
import './findings-register.css'

export type FindingFilters = {
  category: Category | 'all'
  state: 'active' | 'all' | 'archived' | HistoryState
  sort: 'priority' | 'changed' | 'recorded'
  recent: 'any' | '7' | '30'
  work: 'any' | 'ticket' | 'none'
  q: string
}

type RegisterRow = { asset?: Asset; finding?: Finding; key: string; category: Category; entry?: FindingHistory; task?: Pick<FollowUp, 'status'> }
const pageSize = 20
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const formatTimestamp = (iso: string) => `${formatDate(iso.slice(0, 10))} · ${iso.slice(11, 16)} UTC`
const lifecycleViews = [
  ['active', 'Active'], ...(['new', 'ongoing', 'reopened', 'resolved'] as const).map((key) => [key, historyLabels[key]] as const),
  ['archived', 'Archived devices'], ['all', 'All'],
] as const

function deviceMatches(row: RegisterRow, state: FindingFilters['state'], today: string) {
  if (state === 'all') return true
  if (state === 'active') return !!row.finding
  if (state === 'archived') return !!row.entry?.archive
  return !!row.entry && !row.entry.archive && findingHistoryState(row.entry, today) === state
}

/** Older demo entries keep exactly what was recorded as the rule's evidence, without provenance. */
function retainedEvidence(entry: FindingHistory) {
  if (entry.recordedEvidence) return entry.recordedEvidence
  const values: Partial<Record<RecordKey, string>> = {}
  try {
    const input: unknown = JSON.parse(entry.evidence)
    if (Array.isArray(input)) for (const item of input.slice(1)) {
      if (!Array.isArray(item) || typeof item[1] !== 'string') continue
      const field = recordFields.find(({ key }) => key === item[0])
      if (field) values[field.key] = item[1]
    }
  } catch { /* The older record has no readable field evidence. */ }
  return values
}

function recordValues(row: RegisterRow) {
  if (row.finding && row.asset) return findingSources(row.asset, row.finding).map((key) => [key, row.asset![key]] as const)
  return row.entry ? Object.entries(retainedEvidence(row.entry)) as [RecordKey, string | null][] : []
}

function EvidenceSource({ row }: { row: RegisterRow }) {
  const fields = recordValues(row)
  const provenance = row.finding ? row.asset?.provenance : row.entry?.provenance
  const sources = new Set(fields.map(([key]) => provenance?.[key]?.source))
  const labels = [...sources].map((source) => source === 'manual' ? 'Manual' : source === 'csv' ? 'CSV' : 'Source unknown')
  const recorded = fields.map(([key]) => provenance?.[key]?.recordedAt).filter((stamp): stamp is string => !!stamp)
    .sort().at(-1)
  return <><span>{labels.join(' · ') || 'Source unknown'}</span>
    {recorded && <small><time dateTime={recorded}>{shortDate.format(new Date(recorded))}</time></small>}</>
}

export function FindingsPage({ rows, tasks, history, today, filters, onFilter, onSelect, onOpenPage, workspace, limited,
  selectedId, selectedFinding, reviewWindow, members, workTickets }: {
  rows: AssetView[]; tasks: FollowUp[]; history: FindingHistory[]; today: string; filters: FindingFilters
  workTickets?: WorkTicket[]
  workspace?: boolean; limited?: boolean; reviewWindow?: number; members: readonly Member[]
  selectedId?: string; selectedFinding?: Category
  onFilter: (patch: Partial<FindingFilters>) => void
  onSelect: (id: string, trigger?: HTMLElement, finding?: Category) => void
  onOpenPage: (id: string, trigger?: HTMLElement, finding?: Category) => void
}) {
  const [visible, setVisible] = useState(pageSize)
  const [expanded, setExpanded] = useState<string>()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterControlsId = useId()
  const search = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true })
  }, [])
  const { category, state, sort, recent, work, q } = filters
  const trackWork = !!workspace && !limited
  const showWork = trackWork || !workspace
  const allRows = useMemo(() => {
    const result: RegisterRow[] = []
    const byKey = new Map(history.map((entry) => [findingHistoryKey(entry.assetId, entry.category), entry]))
    const byId = new Map(rows.map(({ asset }) => [asset.id, asset]))
    const archivedWork = new Map<string, WorkTicket>()
    if (trackWork) for (const ticket of workTickets ?? []) {
      if (!ticket.archivedDevice || !ticket.category) continue
      const key = findingHistoryKey(ticket.archivedDevice.id, ticket.category)
      const previous = archivedWork.get(key)
      if (!previous || (previous.status === 'done' && ticket.status !== 'done')) archivedWork.set(key, ticket)
    }
    const activeKeys = new Set<string>()
    for (const { asset, findings } of rankFollowUps(rows)) {
      for (const finding of findings) {
        const key = findingHistoryKey(asset.id, finding.category)
        const entry = byKey.get(key)
        if (entry?.archive) continue
        activeKeys.add(key)
        result.push({ asset, finding, key, category: finding.category, entry,
          task: showWork ? relatedFollowUp(tasks, asset.id, finding.category) : undefined })
      }
    }
    for (const entry of history) {
      const asset = entry.archive ? undefined : byId.get(entry.assetId)
      const key = findingHistoryKey(entry.assetId, entry.category)
      if (entry.archive || (asset && entry.resolvedAt && !activeKeys.has(key))) {
        result.push({ asset, key, category: entry.category, entry,
          task: entry.archive ? archivedWork.get(key) : asset && showWork ? relatedFollowUp(tasks, asset.id, entry.category) : undefined })
      }
    }
    return result
  }, [history, rows, showWork, tasks, trackWork, workTickets])

  const needle = q.trim().toLowerCase()
  const cutoff = recent === 'any' ? '' : dateDaysAgo(today, Number(recent) - 1)
  const narrowedRows = allRows.filter(({ asset, finding, entry, category, task }) =>
    (!cutoff || !!entry && entry.changedAt.slice(0, 10) >= cutoff) &&
    (work === 'any' || (work === 'ticket' ? !!task : !task)) &&
    (!needle || [asset?.name, entry?.archive?.name, finding?.title, categoryLabel(category), limited ? '' : asset?.owner]
      .some((text) => text?.toLowerCase().includes(needle))))
  const filtered = narrowedRows.filter((row) => deviceMatches(row, state, today))
  const matches = filtered.filter((row) => category === 'all' || row.category === category)
  if (sort !== 'priority') {
    const field = sort === 'recorded' ? 'firstRecordedAt' : 'changedAt'
    matches.sort((a, b) => (b.entry?.[field] ?? '').localeCompare(a.entry?.[field] ?? ''))
  }
  const categoryFilters = [{ key: 'all' as const, label: 'All findings', count: filtered.length }, ...categories.map(({ key, label }) => ({
    key, label, count: filtered.filter((row) => row.category === key).length,
  }))]
  const gaps = matches.filter(({ finding }) => finding?.kind === 'gap').length
  const unknown = matches.filter(({ finding }) => finding?.kind === 'unknown').length
  const narrowed = category !== 'all' || state !== 'active' || recent !== 'any' || work !== 'any' || !!q
  const filterCount = [category !== 'all', state !== 'active', recent !== 'any', work !== 'any', sort !== 'priority'].filter(Boolean).length
  const deviceCount = new Set(matches.map(({ asset, entry }) => asset?.id ?? entry?.assetId)).size
  const ticketCount = new Set(matches.filter(({ task }) => task).map(({ asset, entry }) => asset?.id ?? entry?.assetId)).size
  const visibleStates = lifecycleViews.filter(([key]) => workspace || key !== 'archived')

  function change(patch: Partial<FindingFilters>) {
    onFilter(patch)
    setVisible(pageSize)
    setExpanded(undefined)
  }
  function clear() {
    change({ category: 'all', state: 'active', recent: 'any', sort: 'priority', work: 'any', q: '' })
    search.current?.focus()
  }

  const categoryControl = <label className="finding-category-control field">Category
    <select className="select" value={category} onChange={(event) => change({ category: event.target.value as FindingFilters['category'] })}>
      {categoryFilters.map(({ key, label, count }) => <option key={key} value={key}>{label} ({count})</option>)}
    </select>
  </label>

  return <div className="page page-findings" data-workspace-findings={workspace ? '' : undefined}>
    <div className="page-header"><div><h1 tabIndex={-1} ref={heading}>Findings</h1><p>Recorded gaps, information to verify, and what changed.</p></div></div>
    <ScrollStrip className="register-views" label="Finding lifecycle views" selected={state}>
      {visibleStates.map(([key, label]) => <button key={key} type="button" aria-pressed={state === key} onClick={() => change({ state: key })}>
        {label}<span className="count">{narrowedRows.filter((row) => (category === 'all' || row.category === category) && deviceMatches(row, key, today)).length}</span>
      </button>)}
    </ScrollStrip>
    <div className="findings-layout">
      <ScrollStrip className="filter-list" label="Finding category" selected={category}>
        {categoryFilters.map(({ key, label, count }) => <button key={key} type="button" className="filter-item" aria-pressed={category === key}
          onClick={() => change({ category: key })}><span>{label}</span><span className="count">{count}</span></button>)}
      </ScrollStrip>
      <div className="finding-register-main">
        {category !== 'all' && <section className="finding-rule" aria-label="Finding rule">
          <div><h2>{categoryLabel(category)}</h2>
            <p>{categoryRules(reviewWindow)[category]} {nextSteps[category]}.</p></div>
          <p className="finding-rule-count">{deviceCount} {deviceCount === 1 ? 'device' : 'devices'}
            {trackWork && <span>{ticketCount} with a ticket · {deviceCount - ticketCount} without one</span>}</p>
        </section>}
        <div className="history-filters">
          <label className="search-field"><span className="sr-only">Search findings</span><Search size={16} aria-hidden="true" />
            <input ref={search} className="input" type="search" value={q} placeholder="Search findings" onChange={(event) => change({ q: event.target.value })} />
          </label>
          {workspace && <button className="button secondary finding-filter-toggle" type="button" aria-expanded={filtersOpen}
            aria-controls={filterControlsId} onClick={() => setFiltersOpen(!filtersOpen)}>
            Filters{filterCount > 0 && <span className="count">{filterCount}</span>}<ChevronDown size={15} aria-hidden="true" />
          </button>}
          <div className="finding-filter-controls" id={filterControlsId} data-expanded={filtersOpen}>
            {workspace && categoryControl}
            <label className="field finding-state-select">Finding state
              <select className="select" value={state} onChange={(event) => change({ state: event.target.value as FindingFilters['state'] })}>
                {visibleStates.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="field">Last changed
              <select className="select" value={recent} onChange={(event) => change({ recent: event.target.value as FindingFilters['recent'] })}>
                <option value="any">Any time</option><option value="7">7 days</option><option value="30">30 days</option>
              </select>
            </label>
            <label className="field">Sort by
              <select className="select" value={sort} onChange={(event) => change({ sort: event.target.value as FindingFilters['sort'] })}>
                <option value="priority">Priority</option><option value="changed">Last change</option><option value="recorded">Newest</option>
              </select>
            </label>
            {trackWork && <label className="field">Work
              <select className="select" value={work} onChange={(event) => change({ work: event.target.value as FindingFilters['work'] })}>
                <option value="any">Any work</option><option value="ticket">Has ticket</option><option value="none">No ticket</option>
              </select>
            </label>}
          </div>
        </div>
        <div className="list-summary">
          <p role="status"><strong>{matches.length} {matches.length === 1 ? 'finding' : 'findings'}</strong></p>
          {gaps + unknown > 0 && <p>{gaps} recorded {gaps === 1 ? 'gap' : 'gaps'} · {unknown} to verify</p>}
          {narrowed && matches.length > 0 && <button type="button" className="button quiet compact clear-filters" onClick={clear}>Clear filters</button>}
        </div>
        {matches.length ? <table className="finding-register" role="table">
          <caption className="sr-only">Findings and their recorded evidence</caption>
          <thead role="rowgroup"><tr role="row">
            <th scope="col">Device</th><th scope="col">Recorded condition</th><th scope="col">Lifecycle</th><th scope="col">First recorded</th>
            <th scope="col" className="register-evidence">Evidence</th>{showWork && <th scope="col" className="register-work">Work</th>}
            <th scope="col" className="register-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {matches.slice(0, visible).map((row) => {
            const { asset, finding, key, category, entry, task } = row
            const lifecycle = entry && findingHistoryState(entry, entry.archive?.at.slice(0, 10) ?? today)
            const selected = !!asset && asset.id === selectedId && category === selectedFinding
            const open = expanded === key
            const name = asset?.name ?? entry?.archive?.name ?? 'Device'
            const title = finding?.title ?? categoryLabel(category)
            const identifier = filterControlsId + '-' + encodeURIComponent((asset?.id ?? entry?.assetId ?? '') + '-' + category)
            const keeper = !limited && asset?.assignedTo && members.find(({ id }) => id === asset.assignedTo)?.displayName
            const summaryValues = recordValues(row).map(([field, value]) => field === 'reviewed' ? formatDate(value ?? '') : value ?? 'Unknown')
            return <tbody key={key} className="finding-row" role="rowgroup" data-selected={selected ? '' : undefined}>
              <tr className="finding-register-line" role="row">
                <th scope="row" role="rowheader" className="register-device">
                  {asset ? <button id={identifier + '-open'} type="button" className="finding-device" aria-current={selected ? true : undefined}
                    onClick={(event) => onSelect(asset.id, event.currentTarget, category)}><DeviceIcon type={asset.type} />{name}</button>
                    : entry?.archive ? <button id={identifier + '-open'} type="button" className="finding-device"
                      onClick={(event) => onOpenPage(entry.assetId, event.currentTarget, category)}>{name}</button> : <strong>{name}</strong>}
                  {asset && !limited && asset.owner && <small>{asset.owner}</small>}
                </th>
                <td role="cell" className="register-condition">
                  <strong className={finding && filters.category !== 'all' && ['endpoint', 'patch', 'backup'].includes(category) ? 'sr-only' : 'finding-condition-title'}>{title}</strong><small data-kind={finding?.kind}>{summaryValues.length ? [...new Set(summaryValues)].join(' · ') : 'Evidence unknown'}</small>
                </td>
                <td role="cell" className="register-lifecycle">
                  {lifecycle ? <FindingLifecycle state={lifecycle} /> : <span className="muted">Date unknown</span>}
                  {entry?.archive && <small>Archived device</small>}
                </td>
                <td role="cell" className="register-date">{entry ? <time dateTime={entry.firstRecordedAt}>{formatDate(entry.firstRecordedAt.slice(0, 10))}</time> : 'Unknown'}
                  {entry?.resolvedAt && <small>Resolved <time dateTime={entry.resolvedAt}>{formatDate(entry.resolvedAt.slice(0, 10))}</time></small>}
                </td>
                <td role="cell" className="register-evidence"><EvidenceSource row={row} /></td>
                {showWork && <td role="cell" className="register-work">{task ? <FollowUpState task={task} /> : <span className="muted">—</span>}</td>}
                <td role="cell" className="register-actions"><button id={identifier + '-toggle'} type="button" className="button quiet compact" aria-expanded={open} aria-controls={identifier}
                  aria-label={`Details for ${title} on ${name}`} onClick={() => setExpanded(open ? undefined : key)}>Details <ChevronDown size={14} aria-hidden="true" /></button></td>
              </tr>
              <tr id={identifier} hidden={!open} className="finding-register-detail" role="row">
                <td role="cell" colSpan={showWork ? 7 : 6}>
                  {open && <div>
                    {finding && asset && <><Evidence asset={asset} finding={finding} />
                      <p className="finding-step"><span className="label">Recommended next step</span> {finding.action}</p></>}
                    {finding && asset && <FindingProvenance asset={asset} finding={finding} showActor={trackWork} />}
                    {!finding && entry && <EvidenceProvenance label="Historical evidence provenance"
                      fields={Object.keys(retainedEvidence(entry)) as RecordKey[]} values={retainedEvidence(entry)} provenance={entry.provenance} showActor={trackWork} />}
                    {entry && <dl className="finding-dates">
                      <div><dt>First recorded</dt><dd><time dateTime={entry.firstRecordedAt}>{formatTimestamp(entry.firstRecordedAt)}</time></dd></div>
                      {entry.changedAt !== entry.firstRecordedAt && <div><dt>{entry.resolvedAt && !finding ? 'Resolved in record' : 'Last changed'}</dt>
                        <dd><time dateTime={entry.changedAt}>{formatTimestamp(entry.changedAt)}</time></dd></div>}
                      {entry.archive && <div><dt>Archived</dt><dd><time dateTime={entry.archive.at}>{formatTimestamp(entry.archive.at)}</time></dd></div>}
                    </dl>}
                    {task && <div className="register-detail-work"><span>Work</span><FollowUpState task={task} /></div>}
                    {keeper && <p className="muted">Record keeper · {keeper}</p>}
                    {asset && <button type="button" id={identifier + '-full'} className="text-link" onClick={(event) => onOpenPage(asset.id, document.getElementById(identifier + '-toggle') ?? event.currentTarget, category)}>
                      Open device page
                    </button>}
                  </div>}
                </td>
              </tr>
            </tbody>
          })}
        </table> : <EmptyState title={narrowed ? 'No matching findings' : 'No active findings'}
          action={narrowed && <button className="button secondary" type="button" onClick={clear}>Clear filters</button>}>
          {narrowed ? 'Try a different search or clear the filters.' : rows.length ? 'No gaps or unknowns are flagged in the current device records.' :
            'Findings will appear here once device details are recorded.'}
        </EmptyState>}
        {visible < matches.length && <div className="table-footer">
          <button className="button secondary" type="button" onClick={() => setVisible(visible + pageSize)}>Show more findings</button>
        </div>}
      </div>
    </div>
  </div>
}
