import { parseFindingHistory } from '../../domain/findingHistory'
import type { FindingHistory } from '../../domain/findingHistory'
import { validateFollowUp } from '../../domain/followUps'
import type { FollowUp } from '../../domain/followUps'
import { categories } from '../../domain/security'
import { makeDemoAssets, makeDemoFollowUps } from './demoSeed'
import { demoTeam } from './demoTeam'
import { parseAssets, readInventory } from './storageV1'
import type { Inventory, StorageAccess } from './storageV1'

export const demoStorageKey = 'asset-security-dashboard.demo.v2'
export type DemoInventory = Inventory & { followUps: FollowUp[]; findingHistory: FindingHistory[] }

export function seedInventory(today: string): DemoInventory {
  return { assets: makeDemoAssets(today), followUps: makeDemoFollowUps(today), findingHistory: [] }
}

export function readDemoInventory(storage: StorageAccess | undefined, today: string): DemoInventory {
  if (!storage) return { ...seedInventory(today), issue: 'unavailable' }
  let raw: string | null
  try {
    raw = storage.getItem(demoStorageKey)
  } catch {
    return { ...seedInventory(today), issue: 'unavailable' }
  }

  if (raw === null) {
    const legacy = readInventory(storage, today)
    if (legacy.issue === 'unavailable') return { ...seedInventory(today), issue: legacy.issue }
    const validLegacy = !legacy.uninitialized && !legacy.issue
    return { ...(validLegacy ? { assets: legacy.assets, followUps: [], findingHistory: [] } : seedInventory(today)), uninitialized: true }
  }

  try {
    const saved = JSON.parse(raw)
    if (saved?.version !== 2 || !Array.isArray(saved.followUps)) throw new Error('Invalid demo inventory')
    const assets = parseAssets(saved.assets)
    const ids = new Set(assets.map(({ id }) => id))
    const taskIds = new Set<string>()
    const activePairs = new Set<string>()
    const followUps = saved.followUps.map((record: FollowUp): FollowUp => {
      const fields = record && validateFollowUp(record, demoTeam).fields
      const { id, assetId, category, version, createdAt, updatedAt } = record
      if (!fields || typeof id !== 'string' || !id || id.length > 100 || taskIds.has(id) ||
          !ids.has(assetId) || !categories.some(({ key }) => key === category) ||
          !Number.isSafeInteger(version) || version < 1 ||
          typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
          typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) throw new Error('Invalid follow-up')
      const pair = JSON.stringify([assetId, category])
      if (fields.status !== 'done') {
        if (activePairs.has(pair)) throw new Error('Duplicate active follow-up')
        activePairs.add(pair)
      }
      taskIds.add(id)
      return { ...fields, id, assetId, category, version, createdAt, updatedAt }
    })
    const findingHistory = saved.findingHistory === undefined ? [] : parseFindingHistory(saved.findingHistory, ids)
    return { assets, followUps, findingHistory }
  } catch {
    return { ...seedInventory(today), issue: 'invalid' }
  }
}

export function saveDemoInventory(storage: StorageAccess | undefined, { assets, followUps, findingHistory }: DemoInventory) {
  try {
    if (!storage) return false
    storage.setItem(demoStorageKey, JSON.stringify({ version: 2, assets, followUps, findingHistory }))
    return true
  } catch {
    return false
  }
}
