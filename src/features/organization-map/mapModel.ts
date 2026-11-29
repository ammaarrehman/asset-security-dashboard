import type { FollowUp, Member } from '../../domain/followUps'
import { findingHistoryKey, findingHistoryState } from '../../domain/findingHistory'
import type { FindingHistory, HistoryState } from '../../domain/findingHistory'
import type { DeviceType } from '../../domain/assets'
import type { AssetView } from '../../domain/insights'
import type { SecurityStatus } from '../../domain/security'
import { custodyLabel } from '../../domain/deviceCustody'

export type Grouping = 'assignment' | 'owner'
export type MapDevice = AssetView & {
  assignment?: string
  findingStates: Partial<Record<HistoryState, number>>
  openTasks: number
  completedTasks: number
}
export type MapGroup = {
  id: string
  name: string
  kind: 'member' | 'unassigned' | 'unavailable' | 'owner' | 'owner-unknown' | 'type'
  devices: MapDevice[]
}

export function groupDevices(rows: AssetView[], members: readonly Member[], tasks: FollowUp[], history: FindingHistory[],
  today: string, limited: boolean, grouping: Grouping) {
  const people = new Map(limited ? [] : members.map((member) => [member.id, member.displayName]))
  const taskCounts = new Map<string, { openTasks: number; completedTasks: number }>()
  if (!limited) for (const task of tasks) {
    const counts = taskCounts.get(task.assetId) ?? { openTasks: 0, completedTasks: 0 }
    if (task.status === 'done') counts.completedTasks++
    else counts.openTasks++
    taskCounts.set(task.assetId, counts)
  }
  const observations = new Map(history.filter((entry) => !entry.resolvedAt)
    .map((entry) => [findingHistoryKey(entry.assetId, entry.category), findingHistoryState(entry, today)]))
  const groups = new Map<string, MapGroup>()
  for (const row of rows) {
    const assigned = limited ? undefined : deviceGroup(row, people, false, 'assignment')
    const { id, name, kind } = grouping === 'assignment' && assigned ? assigned : deviceGroup(row, people, limited, grouping)
    const group = groups.get(id) ?? { id, name, kind, devices: [] }
    const findingStates: MapDevice['findingStates'] = {}
    for (const { category } of row.findings) {
      const state = observations.get(findingHistoryKey(row.asset.id, category))
      if (state) findingStates[state] = (findingStates[state] ?? 0) + 1
    }
    const counts = taskCounts.get(row.asset.id) ?? { openTasks: 0, completedTasks: 0 }
    group.devices.push({ ...row, ...counts, assignment: assigned?.name, findingStates })
    groups.set(id, group)
  }
  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  return [...groups.values()].sort((a, b) => Number(isMissingGroup(a.kind)) - Number(isMissingGroup(b.kind))
    || collator.compare(a.name, b.name) || a.id.localeCompare(b.id))
    .map((group) => ({ ...group, devices: group.devices.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]
      || collator.compare(a.asset.name, b.asset.name) || a.asset.id.localeCompare(b.asset.id)) }))
}

/** Within a group: recorded gaps, then unknown, then clear, so a sector reads like a bar. */
export const statusOrder: Record<SecurityStatus, number> = { attention: 0, unknown: 1, healthy: 2 }
export const deviceTypeGroups: Record<DeviceType, string> = {
  Laptop: 'Laptops', Desktop: 'Desktops', Server: 'Servers', Mobile: 'Mobile devices', Network: 'Network devices', Other: 'Other devices',
}

function deviceGroup({ asset }: AssetView, people: Map<string, string>, limited: boolean, grouping: Grouping): Omit<MapGroup, 'devices'> {
  // Device type is part of the Viewer projection. Keepers, owners and holders are not.
  if (limited) return { id: `type:${asset.type}`, name: deviceTypeGroups[asset.type], kind: 'type' }
  if (grouping === 'owner') return asset.owner ? { id: `owner:${asset.owner}`, name: asset.owner, kind: 'owner' } :
    { id: 'owner-unknown', name: 'Owner not recorded', kind: 'owner-unknown' }
  const assignee = asset.assignedTo
  const person = assignee && people.get(assignee)
  if (person) return { id: assignee, name: person, kind: 'member' }
  return assignee ? { id: 'unavailable', name: 'Record keeper unavailable', kind: 'unavailable' } :
    { id: 'unassigned', name: 'Unassigned', kind: 'unassigned' }
}

export function isMissingGroup(kind: MapGroup['kind']) {
  return kind === 'unassigned' || kind === 'unavailable' || kind === 'owner-unknown'
}

export function filterGroups(groups: MapGroup[], query: string, status: SecurityStatus | 'all', groupId: string, limited: boolean) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  return groups.filter(({ id }) => groupId === 'all' || id === groupId)
    .map((group) => ({ ...group, devices: group.devices.filter(({ asset, status: current, findings, assignment }) => {
      if (status !== 'all' && status !== current) return false
      if (!terms.length) return true
      const searchable = [asset.name, asset.type, asset.os, ...(limited ? [] : [asset.owner, assignment, group.name, asset.custody?.holder]),
        ...findings.map(({ title }) => title)].join(' ').toLocaleLowerCase()
      return terms.every((term) => searchable.includes(term))
    }) })).filter(({ devices }) => devices.length > 0)
}

export function findingSummary({ findings, findingStates }: MapDevice) {
  const states = (['new', 'ongoing', 'reopened'] as const).flatMap((state) =>
    findingStates[state] ? [`${findingStates[state]} ${state}`] : [])
  return `${findings.length} ${findings.length === 1 ? 'finding' : 'findings'}` + (states.length ? ` (${states.join(', ')})` : '')
}

export function taskSummary({ openTasks, completedTasks }: MapDevice) {
  const label = (count: number, state: string) => `${count} ${state} ${count === 1 ? 'follow-up' : 'follow-ups'}`
  return [openTasks ? label(openTasks, 'open') : '',
    completedTasks ? label(completedTasks, 'completed') : ''].filter(Boolean).join(' · ')
}

export function custodySummary({ asset }: MapDevice, limited: boolean) {
  const custody = asset.custody
  if (!custody) return ''
  const label = custodyLabel(custody)
  return !limited && custody.holder ? `${label} · Holder: ${custody.holder}` : label
}

export type Point = { x: number; y: number }
export type LabelSlot = 'below' | 'above' | 'start' | 'end'
export type Caption = { x: number; y: number; anchor: 'start' | 'middle' | 'end' }
export type LabelNode = {
  id: string
  name: string
  /** An optional second line, such as "3 with gaps". */
  detail?: string
  at: Point
  /** The glyph's radius in screen pixels. */
  radius: number
  font: number
  /** Preferred slots, best first. Defaults to below, above, after, before. */
  slots?: readonly LabelSlot[]
  /** Hubs may sit over a device glyph rather than lose their name. */
  hub?: boolean
  /** Longest label in characters before it's clipped. */
  clip?: number
}
type Box = { left: number; top: number; right: number; bottom: number }
const defaultSlots: readonly LabelSlot[] = ['below', 'above', 'start', 'end']

/**
 * Collision-avoiding label placement shared by the organization views. Labels stay legible as the view
 * zooms. Conservative text boxes are enough to choose a nearby slot without DOM measurement or a
 * simulation. Labels that can't be placed clear of other labels and glyphs are left out; the list
 * beside the visualization always names every device.
 */
export function placeMapLabels(nodes: readonly LabelNode[], scale: number, frame?: Box, glyphsOnly: readonly LabelNode[] = []) {
  const box = ({ at, radius }: Pick<LabelNode, 'at' | 'radius'>): Box => {
    const r = radius / scale
    return { left: at.x - r, right: at.x + r, top: at.y - r, bottom: at.y + r }
  }
  const glyphs = [...nodes, ...glyphsOnly].map(box)
  const hubGlyphs = nodes.filter(({ hub }) => hub).map(box)
  const captions: Box[] = []
  const labels = new Map<string, Caption>()
  const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  for (const { id, name, detail, at, radius, font, slots = defaultSlots, hub, clip } of nodes) {
    const lines = detail ? 2 : 1
    const height = ((font + 4) * lines) / scale
    const width = (Math.max(...[name, detail ?? ''].map((text) => Array.from(clipMapLabel(text, clip)).length)) * font * 0.57 + 6) / scale
    const gap = 5 / scale
    const vertical = radius / scale + height / 2 + gap
    const horizontal = radius / scale + gap
    const offsets: Record<LabelSlot, Caption> = {
      below: { x: 0, y: vertical, anchor: 'middle' }, above: { x: 0, y: -vertical, anchor: 'middle' },
      start: { x: horizontal, y: 0, anchor: 'start' }, end: { x: -horizontal, y: 0, anchor: 'end' },
    }
    const candidates = slots.map((slot) => {
      const caption = offsets[slot]
      const left = at.x + caption.x - (caption.anchor === 'start' ? 0 : caption.anchor === 'end' ? width : width / 2)
      const top = at.y + caption.y - height / 2
      return { caption, box: { left, top, right: left + width, bottom: top + height } }
    }).filter(({ box }) => !frame ||
      (box.left >= frame.left && box.top >= frame.top && box.right <= frame.right && box.bottom <= frame.bottom))
    const open = candidates.filter(({ box }) => !captions.some((placed) => overlaps(box, placed)))
    const choice = open.find(({ box }) => !glyphs.some((glyph) => overlaps(box, glyph))) ??
      (hub ? open.find(({ box }) => !hubGlyphs.some((glyph) => overlaps(box, glyph))) : undefined)
    if (choice) {
      labels.set(id, choice.caption)
      captions.push(choice.box)
    }
  }
  return labels
}

export function clipMapLabel(label: string, max = 22) {
  const letters = Array.from(label)
  return letters.length <= max ? label : letters.slice(0, max - 1).join('') + '…'
}
