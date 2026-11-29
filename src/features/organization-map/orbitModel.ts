import { isOutstanding, isReturnRequested } from '../../domain/deviceCustody'
import type { SecurityStatus } from '../../domain/security'
import { isMissingGroup } from './mapModel'
import type { MapDevice, MapGroup, Point } from './mapModel'

/**
 * The approved Orbit rules. Up to `selectableMarks` devices, each mark is its own control. Above that,
 * marks are too close together to target, so selection moves to the keeper or team and devices are chosen
 * in the list. Above `aggregateAbove`, single marks become unreadable and the outer ring aggregates.
 */
export const orbitRules = { selectableMarks: 80, aggregateAbove: 240 } as const

/** World units. The camera fits these to the frame. */
export const orbitRadii = { hub: 46, keeper: 186, ring: 312, band: 13 } as const

export type StatusCounts = Record<SecurityStatus, number>
export type OrbitMark = { device: MapDevice; angle: number; at: Point }
/** An aggregated slice of the outer ring: one team (or the whole sector) and its recorded states. */
export type OrbitBand = { id: string; name: string; start: number; end: number; counts: StatusCounts }
export type OrbitSector = {
  group: MapGroup
  start: number
  end: number
  /** Where the keeper node sits; nudged apart from crowded neighbours, never off its own arc's side. */
  angle: number
  at: Point
  share: number
  counts: StatusCounts
  outstanding: number
  returnsRequested: number
  marks: OrbitMark[]
  bands: OrbitBand[]
}
export type OrbitLayout = {
  sectors: OrbitSector[]
  total: number
  aggregated: boolean
  selectable: boolean
  /** Distance between neighbouring device marks on the ring, in world units. */
  spacing: number
  /** Device mark size in world units. */
  mark: number
}

const turn = Math.PI * 2
const top = -Math.PI / 2
export const polar = (angle: number, radius: number): Point => ({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius })

export function statusCounts(devices: readonly MapDevice[]): StatusCounts {
  const counts: StatusCounts = { attention: 0, unknown: 0, healthy: 0 }
  for (const { status } of devices) counts[status]++
  return counts
}

/**
 * Deterministic orbit: organization at the centre, one arc per keeper (or team, or device type) whose
 * length is its share of devices, and every device on the outer ring in its keeper's sector. Positions
 * show grouping only. Order within a sector follows the group's order: gaps, unknown, then clear.
 */
export function layoutOrbit(groups: readonly MapGroup[], { teams, organizationTotal }: { teams: boolean; organizationTotal?: number }): OrbitLayout {
  const total = groups.reduce((sum, { devices }) => sum + devices.length, 0)
  const organizationSize = organizationTotal ?? total
  const aggregated = total > orbitRules.aggregateAbove
  const gap = groups.length > 1 ? Math.min(0.07, turn * 0.12 / groups.length) : 0
  const unit = total ? (turn - gap * groups.length) / total : 0
  let start = top + gap / 2
  const sectors = groups.map((group): OrbitSector => {
    const end = start + unit * group.devices.length
    const marks = aggregated ? [] : group.devices.map((device, index) => {
      const angle = start + unit * (index + 0.5)
      return { device, angle, at: polar(angle, orbitRadii.ring) }
    })
    const sector: OrbitSector = {
      group, start, end, angle: (start + end) / 2, at: polar((start + end) / 2, orbitRadii.keeper),
      share: organizationSize ? group.devices.length / organizationSize : 0, counts: statusCounts(group.devices),
      outstanding: group.devices.filter(({ asset }) => isOutstanding(asset.custody)).length,
      returnsRequested: group.devices.filter(({ asset }) => isReturnRequested(asset.custody)).length,
      marks, bands: aggregated ? orbitBands(group, start, unit, teams) : [],
    }
    start = end + gap
    return sector
  })
  spreadKeepers(sectors)
  const spacing = total > 1 ? 2 * orbitRadii.ring * Math.sin(unit / 2) : 2 * orbitRadii.ring
  return {
    sectors, total, aggregated, selectable: organizationSize <= orbitRules.selectableMarks, spacing,
    mark: Math.max(4.5, Math.min(16, unit * orbitRadii.ring * 0.56)),
  }
}

/** Above the aggregation threshold a staff sector splits into team bands; Viewer sectors stay whole. */
function orbitBands(group: MapGroup, start: number, unit: number, teams: boolean): OrbitBand[] {
  const parts = new Map<string, MapDevice[]>()
  for (const device of group.devices) {
    const team = teams && group.kind !== 'owner' && group.kind !== 'owner-unknown' ? device.asset.owner?.trim() || '' : group.id
    parts.set(team, [...parts.get(team) ?? [], device])
  }
  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  let offset = start
  return [...parts].sort(([a], [b]) => Number(!a) - Number(!b) || collator.compare(a, b)).map(([team, devices]) => {
    const band = {
      id: `${group.id}|${team}`, name: team === group.id ? group.name : team || 'Team not recorded',
      start: offset, end: offset + unit * devices.length, counts: statusCounts(devices),
    }
    offset = band.end
    return band
  })
}

/** Keeps keeper nodes from overlapping when neighbouring sectors are small, without reordering them. */
function spreadKeepers(sectors: OrbitSector[]) {
  if (sectors.length < 2) return
  const minimum = Math.min(turn / sectors.length, 40 / orbitRadii.keeper)
  for (let pass = 0; pass < 24; pass++) {
    let moved = false
    for (let index = 0; index < sectors.length; index++) {
      const a = sectors[index]
      const b = sectors[(index + 1) % sectors.length]
      const bAngle = index + 1 === sectors.length ? b.angle + turn : b.angle
      const deficit = minimum - (bAngle - a.angle)
      if (deficit > 1e-6) {
        a.angle -= deficit / 2
        b.angle += deficit / 2
        moved = true
      }
    }
    if (!moved) break
  }
  for (const sector of sectors) sector.at = polar(sector.angle, orbitRadii.keeper)
}

/** An annular sector path, in world units. Full circles are drawn as two halves. */
export function arcPath(inner: number, outer: number, start: number, end: number) {
  const span = Math.min(end - start, turn - 1e-4)
  if (span <= 0) return ''
  const stop = start + span
  const large = Number(span > Math.PI)
  const p = (radius: number, angle: number) => {
    const { x, y } = polar(angle, radius)
    return `${x.toFixed(2)} ${y.toFixed(2)}`
  }
  if (inner <= 0) return `M0 0L${p(outer, start)}A${outer} ${outer} 0 ${large} 1 ${p(outer, stop)}Z`
  return `M${p(outer, start)}A${outer} ${outer} 0 ${large} 1 ${p(outer, stop)}L${p(inner, stop)}A${inner} ${inner} 0 ${large} 0 ${p(inner, start)}Z`
}

/** An open arc, for keeper arcs. */
export function strokeArc(radius: number, start: number, end: number) {
  const span = Math.min(end - start, turn - 1e-4)
  if (span <= 0) return ''
  const from = polar(start, radius)
  const to = polar(start + span, radius)
  return `M${from.x.toFixed(2)} ${from.y.toFixed(2)}A${radius} ${radius} 0 ${Number(span > Math.PI)} 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`
}

/** Label slots that point away from the centre (devices) or towards it (keepers). */
export function radialSlots(angle: number, outward: boolean) {
  const x = Math.cos(angle), y = Math.sin(angle)
  const out = Math.abs(x) > 0.55 ? (x > 0 ? 'start' : 'end') : (y > 0 ? 'below' : 'above')
  const opposite = { start: 'end', end: 'start', below: 'above', above: 'below' } as const
  const side = Math.abs(x) > 0.55 ? (y > 0 ? 'below' : 'above') : (x > 0 ? 'start' : 'end')
  const first = outward ? out : opposite[out]
  return [first, side, opposite[side], opposite[first]] as const
}

export function sectorSummary(sector: Pick<OrbitSector, 'group' | 'counts' | 'share' | 'outstanding'>, total: number, limited: boolean) {
  const devices = sector.group.devices.length
  return [
    `${devices} of ${total} ${total === 1 ? 'device' : 'devices'} (${Math.round(sector.share * 100)}%)`,
    `${sector.counts.attention} with gaps`,
    `${sector.counts.unknown} to verify`,
    ...(limited ? [] : [`${sector.outstanding} issued`]),
  ].join(' · ')
}

export function groupNoun(kind: MapGroup['kind'] | undefined, grouping: 'assignment' | 'owner', limited: boolean) {
  if (limited) return { one: 'device type', many: 'device types', all: 'All device types' }
  return grouping === 'owner' ? { one: 'team', many: 'teams', all: 'All teams' } :
    { one: kind && isMissingGroup(kind) ? 'group' : 'keeper', many: 'record keepers', all: 'All record keepers' }
}
