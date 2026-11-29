import { maxAssets, validateAsset } from '../../domain/assets'
import type { Asset } from '../../domain/assets'
import { makeDemoAssets } from './demoSeed'

export const storageKey = 'asset-security-dashboard.inventory.v1'
export type StorageIssue = 'unavailable' | 'invalid'
export type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>
export type Inventory = { assets: Asset[]; issue?: StorageIssue; uninitialized?: boolean }
export function browserStorage() {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

export function readInventory(storage: StorageAccess | undefined, today: string): Inventory {
  let raw: string | null
  try {
    if (!storage) throw new Error('Storage unavailable')
    raw = storage.getItem(storageKey)
  } catch {
    return { assets: makeDemoAssets(today), issue: 'unavailable' }
  }
  if (raw === null) return { assets: makeDemoAssets(today), uninitialized: true }

  try {
    const saved = JSON.parse(raw)
    if (saved?.version !== 1) throw new Error('Invalid inventory')
    return { assets: parseAssets(saved.assets) }
  } catch {
    return { assets: makeDemoAssets(today), issue: 'invalid' }
  }
}

export function parseAssets(input: unknown): Asset[] {
  if (!Array.isArray(input) || input.length > maxAssets) {
    throw new Error('Invalid inventory')
  }
  const ids = new Set<string>()
  return input.map((record: Asset) => {
    if (typeof record?.id !== 'string' || !record.id || record.id.length > 100 ||
        ids.has(record.id) || typeof record.demo !== 'boolean') {
      throw new Error('Invalid asset identifier')
    }
    // A clock change must not make an otherwise valid saved inventory unreadable.
    const result = validateAsset(record, '9999-12-31')
    if (!result.asset) throw new Error('Invalid saved asset')
    ids.add(record.id)
    return { ...result.asset, id: record.id, demo: record.demo }
  })
}
