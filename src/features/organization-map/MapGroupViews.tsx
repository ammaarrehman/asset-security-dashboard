import { ChevronRight, Folder, ListTree, Shapes, UserRound } from 'lucide-react'
import { useRef } from 'react'
import type { KeyboardEvent } from 'react'
import { custodyLabel } from '../../domain/deviceCustody'
import { statusLabels } from '../../domain/security'
import { DeviceIcon, StatusBadge } from '../../ui/Badges'
import { custodySummary, findingSummary, isMissingGroup, taskSummary } from './mapModel'
import type { MapDevice, MapGroup } from './mapModel'
import { CustodyMark, StatusMark } from './OrbitMarks'
import type { StatusCounts } from './orbitModel'

export function MapGroupIcon({ kind, size }: { kind: MapGroup['kind']; size: number }) {
  const Icon = kind === 'member' ? UserRound : kind === 'owner' || kind === 'owner-unknown' ? Folder : kind === 'type' ? Shapes : ListTree
  return <Icon size={size} aria-hidden="true" />
}

export type GroupRow = { group: MapGroup; counts: StatusCounts; share: number; outstanding: number; matched?: number }

/** Each keeper, team or device type with its share of devices and its recorded states. */
export function GroupRows({ rows, label, selected, total, limited, wide = false, onGroup }: {
  rows: readonly GroupRow[]
  label: string
  selected?: string
  total: number
  limited: boolean
  wide?: boolean
  onGroup: (id: string | undefined) => void
}) {
  return <ul className="org-groups" data-wide={wide} aria-label={label}>
    {rows.map(({ group, counts, share, outstanding, matched }) => {
      const pressed = selected === group.id
      const devices = group.devices.length
      return <li key={group.id}>
        <button type="button" className="org-group" aria-pressed={pressed} data-missing={isMissingGroup(group.kind)}
          onClick={() => onGroup(pressed ? undefined : group.id)}>
          <span className="org-group-name"><MapGroupIcon kind={group.kind} size={16} /><strong>{group.name}</strong></span>
          <span className="org-group-count">
            {matched !== undefined && matched !== devices ? `${matched} of ${devices}` : devices} {devices === 1 ? 'device' : 'devices'}
            <span className="org-group-share"> · {Math.round(share * 100)}%</span>
          </span>
          <span className="org-group-bar" aria-hidden="true">
            <span className="org-group-workload" style={{ inlineSize: `${Math.max(2, share * 100)}%` }}>
              {(['attention', 'unknown', 'healthy'] as const).map((status) => counts[status] > 0 &&
                <span key={status} data-status={status} style={{ flexGrow: counts[status] }} />)}
            </span>
          </span>
          <span className="org-group-states">
            <span data-status="attention">{counts.attention} with gaps</span>
            <span data-status="unknown">{counts.unknown} to verify</span>
            {wide && <span>{counts.healthy} no gaps recorded</span>}
            {!limited && outstanding > 0 && <span>{outstanding} issued</span>}
          </span>
          {wide && <ChevronRight className="org-group-chevron" size={16} aria-hidden="true" />}
        </button>
      </li>
    })}
    {!rows.length && <li className="org-groups-empty">{total ? 'No groups match these filters.' : 'No devices recorded yet.'}</li>}
  </ul>
}

/**
 * The orbit's list twin. Arrow keys move through the devices and the orbit follows; Enter opens the device.
 * One row is in the tab order at a time.
 */
export function DeviceRows({ devices, label, active, expanded, limited, showGroup, onActive, onDevice }: {
  devices: readonly { device: MapDevice; group: MapGroup }[]
  label: string
  active?: string
  expanded?: string
  limited: boolean
  showGroup: boolean
  onActive: (id: string | undefined) => void
  onDevice: (id: string, opener: HTMLElement) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  const current = devices.some(({ device }) => device.asset.id === active) ? active : devices[0]?.device.asset.id
  function move(event: KeyboardEvent<HTMLUListElement>) {
    const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-list-device]') ?? [])
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (next === undefined || at < 0) return
    event.preventDefault()
    buttons[Math.max(0, Math.min(buttons.length - 1, next))]?.focus()
  }
  return <ul ref={list} className="org-devices" aria-label={label} onKeyDown={move}>
    {devices.map(({ device, group }) => {
      const { asset, status } = device
      const holder = !limited && asset.custody?.holder
      const fresh = device.findingStates.new
      return <li key={asset.id}>
        <button type="button" className="org-device" data-list-device={asset.id} tabIndex={asset.id === current ? 0 : -1}
          aria-current={asset.id === active || undefined} aria-expanded={expanded === asset.id}
          onFocus={() => onActive(asset.id)} onPointerEnter={() => onActive(asset.id)}
          onClick={(event) => onDevice(asset.id, event.currentTarget)}>
          <StatusMark status={status} />
          <span className="org-device-name">
            <strong>{asset.name}</strong>
            <span className="sr-only">, {statusLabels[status]}</span>
            {(showGroup || fresh) && <span className="org-device-meta">
              {[showGroup ? group.name : '', fresh ? `${fresh} new ${fresh === 1 ? 'finding' : 'findings'}` : ''].filter(Boolean).join(' · ')}
            </span>}
          </span>
          {asset.custody && asset.custody.status !== 'returned' && <span className="org-device-custody">
            <CustodyMark custody={asset.custody} />
            {holder || custodyLabel(asset.custody)}
            {holder && <span className="sr-only"> ({custodyLabel(asset.custody)})</span>}
          </span>}
        </button>
      </li>
    })}
  </ul>
}

/** The paginated device list used by the Keepers, Teams and Device types views and on phones. */
export function MapList({ devices, limited, showGroup, selected, onDevice }: {
  devices: readonly { device: MapDevice; group: MapGroup }[]
  limited: boolean
  showGroup: boolean
  selected?: string
  onDevice: (id: string, opener: HTMLElement) => void
}) {
  return <div className="map-list">
    <ul aria-label="Organization devices">
      {devices.map(({ device, group }) => <li key={device.asset.id}>
        <button type="button" className="map-list-record" aria-expanded={selected === device.asset.id}
          onClick={(event) => onDevice(device.asset.id, event.currentTarget)}>
          <DeviceIcon type={device.asset.type} size={19} />
          <span className="map-list-name"><strong>{device.asset.name}</strong>
            <span>{limited ? device.asset.type : [showGroup ? group.name : '',
              group.kind === 'owner' || group.kind === 'owner-unknown' ? device.assignment ?? 'Unassigned' : device.asset.owner].filter(Boolean).join(' · ')}</span></span>
          <StatusBadge status={device.status} />
          <span className="map-list-meta">{[device.findings.length ? findingSummary(device) : '',
            limited ? '' : taskSummary(device), custodySummary(device, limited)].filter(Boolean).join(' · ')}</span>
        </button>
      </li>)}
    </ul>
  </div>
}
