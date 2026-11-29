import { dateDaysAgo } from './assets'
import { findingHistoryKey, findingHistoryState } from './findingHistory'
import type { FindingHistory } from './findingHistory'
import { controlState } from './insights'
import type { AssetView, ControlState, RecordKey } from './insights'
import type { SecurityStatus } from './security'

export const coverageBands = ['reviewed', 'endpoint', 'patch', 'backup'] as const satisfies readonly RecordKey[]
export const coverageStates = ['gap', 'unknown', 'ok'] as const
export const detailedCoverageLimit = 240
const maxAggregatedGroups = 16

type Counts = Record<ControlState, number>
type BandCounts = Record<RecordKey, Counts>
type BandStates = Record<RecordKey, ControlState>
type Segment = { id: string; bands: BandStates }
type CoverageGroup = { id: string | null; label: string; counts: Record<SecurityStatus, number>; bands: BandCounts; segments: Segment[] }
export type CoverageModel = ReturnType<typeof buildCoverage>

const deviceCounts = () => ({ attention: 0, unknown: 0, healthy: 0 })
const bandCounts = (): BandCounts => ({
  reviewed: { ok: 0, gap: 0, unknown: 0 },
  endpoint: { ok: 0, gap: 0, unknown: 0 },
  patch: { ok: 0, gap: 0, unknown: 0 },
  backup: { ok: 0, gap: 0, unknown: 0 },
})
const priority = { attention: 0, unknown: 1, healthy: 2 }
const compare = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare

/** Summarize the same record states and review findings that Devices and Findings already use. */
export function buildCoverage(rows: readonly AssetView[], groupBy: 'team' | 'type') {
  const groups = new Map<string | null, CoverageGroup>()
  const ordered = [...rows].sort((a, b) => priority[a.status] - priority[b.status] || compare(a.asset.name, b.asset.name))
  const counts = deviceCounts()
  const bands = bandCounts()
  const groupByDevice = new Map<string, CoverageGroup>()
  const aggregated = rows.length > detailedCoverageLimit

  for (const { asset, status, findings } of ordered) {
    const id = groupBy === 'type' ? asset.type : asset.owner.trim() || null
    let group = groups.get(id)
    if (!group) {
      group = { id, label: id ?? 'No team recorded', counts: deviceCounts(), bands: bandCounts(), segments: [] }
      groups.set(id, group)
    }
    const states: BandStates = {
      reviewed: findings.find(({ category }) => category === 'review')?.kind ?? 'ok',
      endpoint: controlState(asset, 'endpoint'),
      patch: controlState(asset, 'patch'),
      backup: controlState(asset, 'backup'),
    }
    group.segments.push({ id: asset.id, bands: states })
    groupByDevice.set(asset.id, group)
    group.counts[status]++
    counts[status]++
    for (const key of coverageBands) {
      group.bands[key][states[key]]++
      bands[key][states[key]]++
    }
  }

  const table = [...groups.values()].sort((a, b) => compare(a.label, b.label))
  const count = rows.length
  if (!aggregated || table.length <= maxAggregatedGroups) {
    return { count, counts, bands, table, ring: table, groupByDevice, aggregated }
  }

  const largest = [...table].sort((a, b) => b.segments.length - a.segments.length)
  const ring = largest.slice(0, maxAggregatedGroups - 1).sort((a, b) => compare(a.label, b.label))
  const remainder: CoverageGroup = { id: null, label: 'Other groups', counts: deviceCounts(), bands: bandCounts(), segments: [] }
  for (const group of largest.slice(maxAggregatedGroups - 1)) {
    remainder.segments.push(...group.segments)
    for (const key of coverageBands) {
      for (const state of coverageStates) remainder.bands[key][state] += group.bands[key][state]
    }
  }
  return { count, counts, bands, table, ring: [...ring, remainder], groupByDevice, aggregated }
}

export function homeLifecycle(rows: readonly AssetView[], history: readonly FindingHistory[], today: string) {
  const activeKeys = new Set(rows.flatMap(({ asset, findings }) =>
    findings.map(({ category }) => findingHistoryKey(asset.id, category))))
  const visibleDevices = new Set(rows.map(({ asset }) => asset.id))
  const recent = dateDaysAgo(today, 6)
  const month = dateDaysAgo(today, 30)
  const counts = { new: 0, reopened: 0, resolved: 0, older: 0 }
  for (const entry of history) {
    if (entry.archive || !visibleDevices.has(entry.assetId)) continue
    const active = activeKeys.has(findingHistoryKey(entry.assetId, entry.category))
    const state = findingHistoryState(entry, today)
    if (active && state === 'new') counts.new++
    if (active && state === 'reopened') counts.reopened++
    if (active && !entry.resolvedAt && entry.firstRecordedAt.slice(0, 10) < month) counts.older++
    if (!active && entry.resolvedAt && entry.resolvedAt.slice(0, 10) >= recent) counts.resolved++
  }
  return counts
}
