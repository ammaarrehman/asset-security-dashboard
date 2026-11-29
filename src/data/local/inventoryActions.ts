import { maxAssets, validateAsset } from '../../domain/assets'
import type { Asset, AssetInput } from '../../domain/assets'
import { makeDemoAssets } from './demoSeed'

export type InventoryAction =
  | { type: 'add'; asset: AssetInput }
  | { type: 'edit'; id: string; asset: AssetInput }
  | { type: 'delete'; id: string }
  | { type: 'import'; assets: AssetInput[] }
  | { type: 'reset' }

export function makeId() {
  // getRandomValues works in browsers even when the origin is not a secure context.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function updateInventory(
  assets: Asset[], action: InventoryAction, today: string, generateId = makeId,
): Asset[] {
  switch (action.type) {
    case 'reset':
      return makeDemoAssets(today)
    case 'delete':
    case 'edit': {
      const existing = assets.find((asset) => asset.id === action.id)
      if (!existing) throw new Error('This device is no longer in the inventory.')
      if (action.type === 'delete') return assets.filter((asset) => asset.id !== action.id)
      const result = validateAsset(action.asset, today)
      if (!result.asset) throw new Error('Check the device details and try again.')
      return assets.map((asset) => asset.id === action.id ? { ...existing, ...result.asset } : asset)
    }
    case 'add':
    case 'import': {
      const incoming = action.type === 'add' ? [action.asset] : action.assets
      if (assets.length + incoming.length > maxAssets) {
        throw new Error(`The inventory can hold up to ${maxAssets.toLocaleString()} devices.`)
      }
      const usedIds = new Set(assets.map((asset) => asset.id))
      const additions = incoming.map((values) => {
        const result = validateAsset(values, today)
        if (!result.asset) throw new Error('Check the device details and try again.')
        for (let attempt = 0; attempt < 10; attempt++) {
          const id = generateId()
          if (id && id.length <= 100 && !usedIds.has(id)) {
            usedIds.add(id)
            return { ...result.asset, id, demo: false }
          }
        }
        throw new Error('A unique device identifier could not be created. Try again.')
      })
      return [...additions, ...assets]
    }
  }
}
