import { reconcileFindingHistory } from '../../domain/findingHistory'
import { dateKey } from '../../domain/assets'
import type { AssetInput } from '../../domain/assets'
import { activeFollowUp, validateFollowUp } from '../../domain/followUps'
import type { FollowUp, FollowUpFields, NewFollowUp } from '../../domain/followUps'
import { getFindings } from '../../domain/security'
import { DataError } from '../DataSource'
import type { DataSource, SourceHealth } from '../DataSource'
import { makeId, updateInventory } from './inventoryActions'
import type { InventoryAction } from './inventoryActions'
import { demoTeam } from './demoTeam'
import { browserStorage } from './storageV1'
import type { StorageAccess } from './storageV1'
import { demoStorageKey, readDemoInventory, saveDemoInventory, seedInventory } from './storageV2'
import type { DemoInventory } from './storageV2'

type Options = {
  storage?: StorageAccess
  today?: () => string
  now?: () => string
  generateId?: () => string
  /** Where cross-tab storage events arrive. Defaults to window when one exists. */
  events?: StorageEvents
}

type StorageEvents = {
  addEventListener(type: 'storage', listener: (event: StorageEvent) => void): void
  removeEventListener(type: 'storage', listener: (event: StorageEvent) => void): void
}

// Messages thrown by updateInventory, mapped to codes. The message itself is shown unchanged.
function toDataError(error: unknown): DataError {
  const message = error instanceof Error ? error.message : 'The inventory could not be updated.'
  if (message.startsWith('This device is no longer')) return new DataError('not_found', message)
  if (message.startsWith('The inventory can hold')) return new DataError('capacity', message)
  if (message.startsWith('Check the device details')) return new DataError('validation', message)
  return new DataError('unavailable', message)
}

export function withDemoStorageLock<T>(write: () => T): Promise<T> {
  const locks = typeof window === 'undefined' ? undefined : window.navigator.locks
  return locks ? locks.request(demoStorageKey, write) : Promise.resolve().then(write)
}

/**
 * Browser-storage records for the public demo. The v1 key is read only during migration:
 * - The first load seeds the fictional devices and saves them.
 * - Every write rereads storage first, so a change made in another tab is not overwritten blindly.
 * - If storage is unavailable, changes stay in memory for the session.
 * - If saved records cannot be read, they are left untouched until the user confirms a demo reset.
 */
export class LocalDataSource implements DataSource {
  readonly mode = 'demo' as const
  private state: DemoInventory
  private readonly storage: StorageAccess | undefined
  private readonly now: () => string
  private readonly today: () => string
  private readonly generateId: (() => string) | undefined
  private readonly events: Options['events']

  constructor(options: Options = {}) {
    this.storage = 'storage' in options ? options.storage : browserStorage()
    this.now = options.now ?? (() => new Date().toISOString())
    this.today = options.today ?? (() => dateKey())
    this.generateId = options.generateId
    this.events = options.events ?? (typeof window === 'undefined' ? undefined : window)
    const today = this.today()
    const initial = readDemoInventory(this.storage, today)
    this.state = this.observeFindings(initial, today)
    if (!initial.issue && (initial.uninitialized || this.state !== initial) && !saveDemoInventory(this.storage, this.state)) {
      this.state = { ...this.state, issue: 'unavailable' }
    }
  }

  /** The current records, synchronously, so the first render matches v1 without a loading state. */
  snapshot() {
    const health: SourceHealth = { storage: this.state.issue ?? 'ok' }
    return { assets: this.state.assets, followUps: this.state.followUps, findingHistory: this.state.findingHistory, health }
  }

  async listAssets() {
    return this.state.assets
  }

  async health() {
    return this.snapshot().health
  }

  async createAsset(input: AssetInput) {
    return (await this.commitAssets({ type: 'add', asset: input }))[0]
  }

  async updateAsset(id: string, input: AssetInput) {
    return (await this.commitAssets({ type: 'edit', id, asset: input })).find((asset) => asset.id === id)!
  }

  async deleteAsset(id: string) {
    await this.commitAssets({ type: 'delete', id })
  }

  async importAssets(inputs: AssetInput[]) {
    await this.commitAssets({ type: 'import', assets: inputs })
    return inputs.length
  }

  async resetDemo() {
    await this.commit((_, today) => seedInventory(today), true)
  }

  subscribe(listener: () => void) {
    const events = this.events
    if (!events) return () => {}
    const sync = (event: StorageEvent) => {
      if (!this.storage || event.storageArea !== this.storage || (event.key !== demoStorageKey && event.key !== null)) return
      if (this.state.issue) return
      const latest = readDemoInventory(this.storage, this.today())
      this.state = latest.issue ? { ...this.state, issue: latest.issue } : latest
      listener()
    }
    events.addEventListener('storage', sync)
    return () => events.removeEventListener('storage', sync)
  }

  // The clock can activate or clear a review finding even when no device was edited.
  async listFindingHistory() {
    const current = await this.commit((previous) => previous)
    return current.findingHistory
  }

  async listFollowUps() {
    return this.state.followUps
  }

  async listMembers() {
    return demoTeam
  }

  async createFollowUp(input: NewFollowUp) {
    const { assetId, category } = input
    return this.changeFollowUps((previous, today) => {
      const asset = previous.assets.find(({ id }) => id === assetId)
      if (!asset) throw new DataError('not_found', 'This device is no longer in the inventory.')
      if (!getFindings(asset, today).some((finding) => finding.category === category)) {
        throw new DataError('conflict', 'The finding has cleared. Refresh the device before starting a follow-up.')
      }
      if (activeFollowUp(previous.followUps, assetId, category)) {
        throw new DataError('conflict', 'There is already an active follow-up for this finding.')
      }
      const fields = this.followUpFields({ ...input, status: 'open' })
      const timestamp = new Date().toISOString()
      return { ...fields, assetId, category, id: makeId(), version: 1, createdAt: timestamp, updatedAt: timestamp }
    })
  }

  async updateFollowUp(id: string, expectedVersion: number, patch: Partial<FollowUpFields>) {
    return this.changeFollowUps((previous) => {
      const task = previous.followUps.find((entry) => entry.id === id)
      if (!task) throw new DataError('not_found', 'This follow-up is no longer available.')
      if (task.version !== expectedVersion) {
        throw new DataError('conflict', 'This follow-up changed in another tab. Close the editor and reopen it to see the latest version.')
      }
      const fields = this.followUpFields({ ...task, ...patch })
      if (fields.status !== 'done' && task.status === 'done' && activeFollowUp(previous.followUps, task.assetId, task.category)) {
        throw new DataError('conflict', 'Close the other active follow-up before reopening this one.')
      }
      return { ...task, ...fields, version: task.version + 1, updatedAt: new Date().toISOString() }
    })
  }

  private followUpFields(input: FollowUpFields) {
    const result = validateFollowUp(input, demoTeam)
    if (!result.fields) throw new DataError('validation', result.error)
    return result.fields
  }

  private async changeFollowUps(change: (previous: DemoInventory, today: string) => FollowUp) {
    const updated = await this.commit((previous, today) => {
      const task = change(previous, today)
      return { ...previous, followUps: [task, ...previous.followUps.filter(({ id }) => id !== task.id)] }
    })
    return updated.followUps[0]
  }

  private async commitAssets(action: InventoryAction) {
    const updated = await this.commit((previous, today) => {
      try {
        const assets = updateInventory(previous.assets, action, today, this.generateId)
        const followUps = action.type === 'delete'
          ? previous.followUps.filter(({ assetId }) => assetId !== action.id)
          : previous.followUps
        return { ...previous, assets, followUps }
      } catch (error) {
        throw toDataError(error)
      }
    })
    return updated.assets
  }

  private observeFindings(inventory: DemoInventory, today: string): DemoInventory {
    const history = reconcileFindingHistory(inventory.findingHistory, inventory.assets, today, this.now())
    return history === inventory.findingHistory ? inventory : { ...inventory, findingHistory: history }
  }

  private commit(change: (previous: DemoInventory, today: string) => DemoInventory, reset = false) {
    return withDemoStorageLock(() => {
      const today = this.today()
      const latest = this.state.issue ? this.state : readDemoInventory(this.storage, today)
      // Even an unsuccessful change refreshes the snapshot before queries are invalidated.
      this.state = latest.issue ? { ...this.state, issue: latest.issue } : latest
      const next = this.observeFindings(change(this.state, today), today)
      if (!reset && next === this.state) return this.state
      const issue = reset || !latest.issue
        ? saveDemoInventory(this.storage, next) ? undefined : 'unavailable'
        : latest.issue
      this.state = { ...next, issue }
      return this.state
    })
  }
}
