import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { custodyLabel, isOutstanding } from '../../domain/deviceCustody'
import type { CustodyStatus } from '../../domain/deviceCustody'
import { StatusBadge } from '../../ui/Badges'
import { findingSummary } from './mapModel'
import type { MapDevice } from './mapModel'
import { CustodyMark } from './OrbitMarks'

type CustodyFilter = 'outstanding' | Exclude<CustodyStatus, 'unrecorded'>
const filters: Record<CustodyFilter, string> = {
  outstanding: 'Out with people', return_requested: 'Return requested', issued: 'Issued', returned: 'Returned',
}
const order: Partial<Record<CustodyStatus, number>> = { return_requested: 0, issued: 1, returned: 2 }

/**
 * Holders & custody: "everything Lee holds" and "what's due back". Holders are recorded names, not
 * workspace members. The current custody read carries the holder and status; handoff dates, holder kind
 * and history stay on each device's Custody section.
 */
export function CustodyView({ devices, expanded, onDevice }: {
  devices: readonly MapDevice[]
  expanded?: string
  onDevice: (id: string, opener: HTMLElement) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CustodyFilter>('outstanding')
  const collator = useMemo(() => new Intl.Collator('en', { numeric: true, sensitivity: 'base' }), [])
  const recorded = useMemo(() => devices.filter(({ asset }) => asset.custody)
    .sort((a, b) => (order[a.asset.custody!.status] ?? 3) - (order[b.asset.custody!.status] ?? 3)
      || collator.compare(a.asset.custody!.holder ?? '', b.asset.custody!.holder ?? '') || collator.compare(a.asset.name, b.asset.name)),
  [devices, collator])
  const outstanding = recorded.filter(({ asset }) => isOutstanding(asset.custody))
  const holders = new Set(outstanding.map(({ asset }) => asset.custody?.holder?.trim().toLocaleLowerCase()).filter(Boolean)).size
  const requested = outstanding.filter(({ asset }) => asset.custody?.status === 'return_requested').length
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const shown = recorded.filter(({ asset, assignment }) => {
    const status = asset.custody!.status
    if (filter === 'outstanding' ? !isOutstanding(asset.custody) : status !== filter) return false
    const text = [asset.custody?.holder, asset.name, asset.owner, assignment].join(' ').toLocaleLowerCase()
    return terms.every((term) => text.includes(term))
  })

  return <section className="org-custody" aria-labelledby="org-custody-title">
    <div className="org-custody-head">
      <h2 id="org-custody-title">Holders & custody</h2>
      <p>{outstanding.length} {outstanding.length === 1 ? 'device' : 'devices'} issued to {holders} {holders === 1 ? 'holder' : 'holders'}
        {' · '}{requested} {requested === 1 ? 'return' : 'returns'} requested</p>
      <p className="org-note">Holders are names recorded at handoff, not workspace members. Handoff dates and history are in each device’s custody section.</p>
    </div>
    <div className="map-filters">
      <label className="map-search">
        <span className="sr-only">Find a holder or device</span><Search size={17} aria-hidden="true" />
        <input className="input" type="search" value={query} placeholder="Find a holder or device" onChange={(event) => setQuery(event.target.value)} />
      </label>
      <label><span className="sr-only">Custody</span>
        <select className="select" value={filter} onChange={(event) => setFilter(event.target.value as CustodyFilter)}>
          {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    <p className="map-result-count" role="status">{shown.length} {shown.length === 1 ? 'record' : 'records'}</p>
    {shown.length ? <div className="org-custody-table">
      <table>
        <caption className="sr-only">Devices by holder, {filters[filter].toLocaleLowerCase()}</caption>
        <thead><tr><th scope="col">Holder</th><th scope="col">Device</th><th scope="col">Custody</th><th scope="col">Condition</th><th scope="col">Record keeper</th></tr></thead>
        <tbody>
          {shown.map((device) => {
            const { asset } = device
            return <tr key={asset.id} data-state={asset.custody!.status} data-selected={expanded === asset.id || undefined}>
              <th scope="row">{asset.custody!.holder ?? 'Holder not shown'}</th>
              <td><button type="button" className="org-custody-device" aria-expanded={expanded === asset.id}
                onClick={(event) => onDevice(asset.id, event.currentTarget)}>{asset.name}</button>
                <span>{asset.owner || 'Team not recorded'}</span></td>
              <td><span className="org-custody-state" data-state={asset.custody!.status}><CustodyMark custody={asset.custody} />{custodyLabel(asset.custody)}</span></td>
              <td><StatusBadge status={device.status} />{device.findings.length > 0 && <span className="org-custody-findings">{findingSummary(device)}</span>}</td>
              <td>{device.assignment ?? (asset.assignedTo ? 'Record keeper unavailable' : 'No record keeper')}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div> : <div className="map-empty"><h2>{recorded.length ? 'No custody records match' : 'No handoffs recorded yet'}</h2>
      <p>{recorded.length ? 'Change the search or custody filter.' : 'Record a handoff from a device’s custody section to see who holds it here.'}</p></div>}
  </section>
}
