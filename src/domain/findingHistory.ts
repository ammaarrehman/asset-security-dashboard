import { dateDaysAgo } from './assets'
import type { Asset } from './assets'
import { findingSources } from './insights'
import type { RecordKey } from './insights'
import type { DeviceProvenance } from './provenance'
import { categories, getFindings } from './security'
import type { Category } from './security'

export type FindingHistory = {
  assetId: string
  category: Category
  firstRecordedAt: string
  reopened: boolean
  changedAt: string
  resolvedAt: string | null
  evidence: string
  recordedEvidence?: Partial<Record<RecordKey, string | null>>
  provenance?: DeviceProvenance
  archive?: { name: string; at: string }
}

export type FindingEvent = {
  id: number
  at: string
  actorId: string | null
  actorLabel: string | null
  transition: 'recorded' | 'changed' | 'resolved' | 'reopened'
  category: Category
  recordedEvidence: FindingHistory['recordedEvidence']
  provenance: DeviceProvenance
}

export const historyStates = ['new', 'ongoing', 'resolved', 'reopened'] as const
export type HistoryState = (typeof historyStates)[number]
export const historyLabels: Record<HistoryState, string> = { new: 'New', ongoing: 'Ongoing', resolved: 'Resolved', reopened: 'Reopened' }
export const recentFindingDays = 7

export const findingHistoryKey = (assetId: string, category: Category) => JSON.stringify([assetId, category])

export function findingHistoryState(entry: FindingHistory, today: string): HistoryState {
  if (entry.resolvedAt) return 'resolved'
  if (entry.reopened) return 'reopened'
  return entry.firstRecordedAt.slice(0, 10) > dateDaysAgo(today, recentFindingDays) ? 'new' : 'ongoing'
}

export function reconcileFindingHistory(history: FindingHistory[], assets: Asset[], today: string, observedAt: string) {
  const previous = new Map(history.map((entry) => [findingHistoryKey(entry.assetId, entry.category), entry]))
  const next: FindingHistory[] = []
  for (const asset of assets) {
    const findings = getFindings(asset, today)
    for (const { key: category } of categories) {
      const entry = previous.get(findingHistoryKey(asset.id, category))
      const finding = findings.find((item) => item.category === category)
      if (finding) {
        const evidence = JSON.stringify([finding.kind, ...findingSources(asset, finding).map((key) => [key, asset[key]])])
        if (!entry) next.push({ assetId: asset.id, category, evidence, firstRecordedAt: observedAt,
          reopened: false, changedAt: observedAt, resolvedAt: null })
        else if (entry.resolvedAt || entry.evidence !== evidence) {
          next.push({ ...entry, evidence, reopened: entry.reopened || entry.resolvedAt !== null,
            changedAt: observedAt > entry.changedAt ? observedAt : entry.changedAt, resolvedAt: null })
        } else next.push(entry)
      } else if (entry) {
        const changedAt = observedAt > entry.changedAt ? observedAt : entry.changedAt
        next.push(entry.resolvedAt ? entry : { ...entry, changedAt, resolvedAt: changedAt })
      }
    }
  }
  return next.length === history.length && next.every((entry, index) => entry === history[index]) ? history : next
}

export function parseFindingHistory(input: unknown, assetIds: Set<string>): FindingHistory[] {
  if (!Array.isArray(input) || input.length > assetIds.size * categories.length) throw new Error('Invalid finding history')
  const seen = new Set<string>()
  const validTimestamp = (value: unknown): value is string =>
    typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value

  return input.map((entry: FindingHistory) => {
    if (!entry || !assetIds.has(entry.assetId) || !categories.some(({ key }) => key === entry.category) ||
        !validTimestamp(entry.firstRecordedAt) || typeof entry.reopened !== 'boolean' || !validTimestamp(entry.changedAt) ||
        entry.firstRecordedAt > entry.changedAt ||
        (entry.resolvedAt !== null && entry.resolvedAt !== entry.changedAt) ||
        typeof entry.evidence !== 'string' || !entry.evidence || entry.evidence.length > 256) throw new Error('Invalid finding history entry')
    const key = findingHistoryKey(entry.assetId, entry.category)
    if (seen.has(key)) throw new Error('Duplicate finding history entry')
    seen.add(key)
    const { assetId, category, firstRecordedAt, reopened, changedAt, resolvedAt, evidence } = entry
    return { assetId, category, firstRecordedAt, reopened, changedAt, resolvedAt, evidence }
  })
}
