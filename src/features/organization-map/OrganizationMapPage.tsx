import { Search, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useAppState } from '../../app/AppState'
import { isOutstanding } from '../../domain/deviceCustody'
import { statusLabels } from '../../domain/security'
import type { SecurityStatus } from '../../domain/security'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { CustodyView } from './CustodyView'
import { DeviceRows, GroupRows, MapList } from './MapGroupViews'
import type { GroupRow } from './MapGroupViews'
import { filterGroups, groupDevices } from './mapModel'
import type { Grouping, MapDevice, MapGroup } from './mapModel'
import { groupNoun, layoutOrbit, orbitRules, sectorSummary, statusCounts } from './orbitModel'
import { OrbitView } from './OrbitView'
import './organization-map.css'

const listPageSize = 25
const twinStep = 30
type Mode = 'orbit' | 'groups' | 'custody'
type Tab = { id: string; label: string; mode: Mode; grouping?: Grouping }

export function OrganizationMapPage({ name, limited }: { name: string; limited: boolean }) {
  const { rows, members, followUps, findingHistory, today, deviceId, openDevice } = useAppState()
  const heading = useRef<HTMLHeadingElement>(null)
  const twinHeading = useRef<HTMLHeadingElement>(null)
  const resultCount = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    // The lazy page can replace its focused loading heading between paints.
    if (document.activeElement === document.body) heading.current?.focus()
  }, [])
  const wide = useMediaQuery('(min-width: 900px)')
  const [modeChoice, setMode] = useState<Mode>()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<SecurityStatus | 'all'>('all')
  const [grouping, setGrouping] = useState<Grouping>('assignment')
  const [groupId, setGroupId] = useState<string>()
  const [listPage, setListPage] = useState(0)
  const [twinLimit, setTwinLimit] = useState(twinStep)
  const [activeId, setActiveId] = useState<string>()

  const mode: Mode = modeChoice === 'custody' && limited ? 'groups' : modeChoice === 'orbit' && !wide ? 'groups' : modeChoice ?? (wide ? 'orbit' : 'groups')
  const groups = useMemo(() => groupDevices(rows, members, followUps, findingHistory, today, limited, grouping),
    [rows, members, followUps, findingHistory, today, limited, grouping])
  const total = rows.length
  const activeGroup = groups.find(({ id }) => id === groupId)
  const filtered = useMemo(() => filterGroups(groups, query, status, 'all', limited), [groups, query, status, limited])
  const filtering = Boolean(query.trim() || status !== 'all')
  const matches = useMemo(() => filtering ? new Set(filtered.flatMap(({ devices }) => devices.map(({ asset }) => asset.id))) : null,
    [filtering, filtered])
  const scoped = activeGroup ? filtered.filter(({ id }) => id === activeGroup.id) : filtered
  const scopedDevices = useMemo(() => scoped.flatMap((group) => group.devices.map((device) => ({ device, group }))), [scoped])
  const count = scopedDevices.length
  const page = Math.max(0, Math.min(listPage, Math.ceil(count / listPageSize) - 1))
  // Above the aggregation threshold, choosing a group drills the orbit into that group's devices.
  const drill = activeGroup && total > orbitRules.aggregateAbove ? activeGroup : undefined
  const layout = useMemo(() => layoutOrbit(drill ? [drill] : groups, { teams: !limited, organizationTotal: total }),
    [drill, groups, limited, total])
  const groupRows = useMemo(() => {
    const matchedBy = new Map(filtered.map(({ id, devices }) => [id, devices.length]))
    return groups.flatMap((group): GroupRow[] => {
      const hits = matchedBy.get(group.id) ?? 0
      return filtering && !hits ? [] : [{
        group, counts: statusCounts(group.devices), share: total ? group.devices.length / total : 0,
        outstanding: group.devices.filter(({ asset }) => isOutstanding(asset.custody)).length, matched: filtering ? hits : undefined,
      }]
    })
  }, [groups, filtered, filtering, total])
  const noun = groupNoun(activeGroup?.kind, grouping, limited)
  const selectedRow = activeGroup && groupRows.find(({ group }) => group.id === activeGroup.id)

  const tabs: Tab[] = [
    ...(wide ? [{ id: 'orbit', label: 'Orbit', mode: 'orbit' as const }] : []),
    ...(limited ? [{ id: 'types', label: 'Device types', mode: 'groups' as const }] : [
      { id: 'keepers', label: 'Keepers', mode: 'groups' as const, grouping: 'assignment' as const },
      { id: 'custody', label: 'Holders & custody', mode: 'custody' as const },
      { id: 'teams', label: 'Teams', mode: 'groups' as const, grouping: 'owner' as const },
    ]),
  ]
  const tabPressed = (tab: Tab) => tab.mode === mode && (!tab.grouping || tab.grouping === grouping)

  function chooseGroup(id: string | undefined, focus?: 'twin') {
    setGroupId(id)
    setListPage(0)
    setTwinLimit(twinStep)
    if (focus) requestAnimationFrame(() => (twinHeading.current ?? resultCount.current)?.focus())
  }
  function changeGrouping(next: Grouping) {
    if (next === grouping) return
    setGrouping(next)
    chooseGroup(undefined)
  }
  function inspect(id: string, opener: HTMLElement) {
    setActiveId(id)
    openDevice(id, opener)
  }
  function clearFilters() {
    setQuery('')
    setStatus('all')
    setListPage(0)
    resultCount.current?.focus()
  }

  const searchLabel = limited ? 'Find a device' : 'Find a device, keeper or holder'
  const filters = <div className="map-filters">
    <label className="map-search">
      <span className="sr-only">{searchLabel}</span><Search size={17} aria-hidden="true" />
      <input className="input" type="search" value={query} placeholder={searchLabel} onChange={(event) => {
        setQuery(event.target.value)
        setListPage(0)
        setTwinLimit(twinStep)
      }} />
    </label>
    {!limited && mode === 'orbit' && <label><span className="sr-only">Group by</span>
      <select className="select" value={grouping} onChange={(event) => changeGrouping(event.target.value as Grouping)}>
        <option value="assignment">Group: Keeper</option>
        <option value="owner">Group: Team</option>
      </select>
    </label>}
    <label><span className="sr-only">Device status</span>
      <select className="select" value={status} onChange={(event) => {
        setStatus(event.target.value as SecurityStatus | 'all')
        setListPage(0)
        setTwinLimit(twinStep)
      }}>
        <option value="all">All statuses</option>
        {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {filtering && <button type="button" className="button quiet" onClick={clearFilters}><X size={15} aria-hidden="true" /> Clear filters</button>}
  </div>
  const countText = <p className="map-result-count" id="map-results" ref={resultCount} role="status" tabIndex={-1}>
    {filtering || activeGroup ? `${count} of ${total} devices` : `${total} ${total === 1 ? 'device' : 'devices'}`}
  </p>
  const selection = activeGroup && <div className="org-selection">
    <p className="org-eyebrow">Selected {noun.one}</p>
    <h2 ref={twinHeading} tabIndex={-1}>{activeGroup.name}</h2>
    {selectedRow && <p>{sectorSummary(selectedRow, total, limited)}</p>}
    <button type="button" className="button secondary compact" onClick={() => chooseGroup(undefined, mode === 'orbit' ? 'twin' : undefined)}>
      {noun.all}
    </button>
  </div>
  const empty = (title: string, body: string) => <div className="map-empty"><h2>{title}</h2><p>{body}</p></div>
  const noMatches = empty('No devices match these filters', 'Change the search or filters to see more devices.')

  return <section className="page page-map">
    <header className="page-header">
      <div>
        <h1 ref={heading} tabIndex={-1}>Organization</h1>
        <p>{limited ? 'Devices in your organization’s records, grouped by type.' :
          'Record keepers, teams and the people holding devices, from your organization’s records.'}</p>
      </div>
      {tabs.length > 1 && <div className="map-view-switch" role="group" aria-label="Organization view">
        {tabs.map((tab) => <button key={tab.id} type="button" className="button quiet" aria-pressed={tabPressed(tab)}
          onClick={() => {
            setMode(tab.mode)
            if (tab.grouping) changeGrouping(tab.grouping)
          }}>{tab.label}</button>)}
      </div>}
    </header>
    {mode === 'custody' ? <CustodyView devices={groups.flatMap(({ devices }) => devices)} expanded={deviceId} onDevice={inspect} /> :
      !total ? <>{filters}{countText}{empty('No devices recorded yet', 'Devices will appear here when they’re added to Devices.')}</> :
      mode === 'orbit' ? <div className="org-orbit-layout">
        <OrbitView name={name} layout={layout} organizationTotal={total} limited={limited} grouping={grouping} selectedGroup={activeGroup?.id}
          activeId={activeId} expanded={deviceId} matches={matches} onGroup={(id) => chooseGroup(id)} onActive={setActiveId} onDevice={inspect} />
        <section className="org-twin" aria-label={`${limited ? 'Device types' : grouping === 'owner' ? 'Teams' : 'Record keepers'} and devices`}>
          {filters}
          {countText}
          {selection}
          {!activeGroup && !filtering ? <>
            <h2 className="org-twin-title" ref={twinHeading} tabIndex={-1}>{limited ? 'Device types' : grouping === 'owner' ? 'Teams' : 'Record keepers'}</h2>
            {!layout.selectable && <p className="org-twin-hint">Select a {noun.one} below to choose a device, or search by device name.</p>}
            <GroupRows rows={groupRows} label={noun.many[0].toLocaleUpperCase() + noun.many.slice(1)} total={total} limited={limited}
              onGroup={(id) => chooseGroup(id, 'twin')} />
          </> : count ? <TwinDevices devices={scopedDevices} limit={twinLimit} onMore={() => setTwinLimit((limit) => limit + twinStep)}>
            {(shown) => <DeviceRows devices={shown} label="Organization devices" active={activeId} expanded={deviceId} limited={limited}
              showGroup={!activeGroup} onActive={setActiveId} onDevice={inspect} />}
          </TwinDevices> : noMatches}
          {count > 0 && (activeGroup || filtering) ?
            <p className="org-note">Arrow keys move through this list{layout.aggregated ? '' : ' and the orbit follows'}. Enter opens the device.</p> :
            layout.selectable && !filtering && <p className="org-note">Select a {noun.one} to list its devices, or search for one.</p>}
        </section>
      </div> : <>
        {filters}
        {countText}
        <GroupRows rows={groupRows} wide label={limited ? 'Device types' : grouping === 'owner' ? 'Teams' : 'Record keepers'}
          selected={activeGroup?.id} total={total} limited={limited} onGroup={(id) => chooseGroup(id)} />
        {selection}
        {count ? <MapResults page={page} count={count} onPage={setListPage}>
          <MapList devices={scopedDevices.slice(page * listPageSize, (page + 1) * listPageSize)} limited={limited}
            showGroup={!activeGroup} selected={deviceId} onDevice={inspect} />
        </MapResults> : noMatches}
      </>}
    <p className="map-note">Status reflects the device record. Unknown means information is missing or needs review.</p>
  </section>
}

function TwinDevices({ devices, limit, onMore, children }: {
  devices: { device: MapDevice; group: MapGroup }[]
  limit: number
  onMore: () => void
  children: (shown: { device: MapDevice; group: MapGroup }[]) => ReactNode
}) {
  const shown = devices.length > limit ? devices.slice(0, limit) : devices
  const region = useRef<HTMLDivElement>(null)
  const nextRow = useRef<number>(null)
  useLayoutEffect(() => {
    if (nextRow.current === null) return
    region.current?.querySelectorAll<HTMLButtonElement>('[data-list-device]')[nextRow.current]?.focus()
    nextRow.current = null
  }, [limit])
  return <div className="org-twin-devices" ref={region}>
    {children(shown)}
    {devices.length > limit && <button type="button" className="button secondary compact org-more" onClick={() => {
      nextRow.current = shown.length
      onMore()
    }}>
      Show {Math.min(twinStep, devices.length - limit)} more of {devices.length - limit}
    </button>}
  </div>
}

function MapResults({ page, count, onPage, children }: {
  page: number; count: number; onPage: (page: number) => void; children: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const paging = useRef(false)
  const pages = Math.ceil(count / listPageSize)
  const current = page
  useLayoutEffect(() => {
    if (!paging.current) return
    paging.current = false
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }, [current])

  function move(next: number) {
    paging.current = true
    onPage(next)
  }

  return <>
    {pages > 1 && <div className="map-range-row">
      <h2 ref={heading} className="map-range" tabIndex={-1}>
        Devices {current * listPageSize + 1}–{Math.min((current + 1) * listPageSize, count)} of {count}
      </h2>
    </div>}
    {children}
    {pages > 1 && <div className="map-pagination" role="group" aria-label="Device list pages">
      <button type="button" className="button secondary" disabled={current === 0} onClick={() => move(current - 1)}>Previous</button>
      <button type="button" className="button secondary" disabled={current === pages - 1} onClick={() => move(current + 1)}>Next</button>
    </div>}
  </>
}
