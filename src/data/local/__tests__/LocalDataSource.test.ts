import { findingHistoryState } from '../../../domain/findingHistory'
import { describe, expect, it } from 'vitest'
import { dateDaysAgo, emptyAsset, maxAssets } from '../../../domain/assets'
import { DataError } from '../../DataSource'
import { makeDemoAssets } from '../demoSeed'
import { LocalDataSource } from '../LocalDataSource'
import { storageKey as legacyKey } from '../storageV1'
import { demoStorageKey as storageKey } from '../storageV2'

const today = '2026-11-10'
const draft = { ...emptyAsset, name: 'Volunteer Laptop' }

function memoryStorage(initial?: string, { failWrites = false } = {}) {
  const data = new Map<string, string>()
  if (initial !== undefined) data.set(storageKey, initial)
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failWrites) throw new Error('QuotaExceededError')
      data.set(key, value)
    },
  }
}

function eventHub() {
  const listeners = new Set<(event: StorageEvent) => void>()
  return {
    addEventListener: (_: string, listener: (event: StorageEvent) => void) => { listeners.add(listener) },
    removeEventListener: (_: string, listener: (event: StorageEvent) => void) => { listeners.delete(listener) },
    emit: (event: Partial<StorageEvent>) => listeners.forEach((listener) => listener(event as StorageEvent)),
    get size() { return listeners.size },
  }
}

const source = (storage: ReturnType<typeof memoryStorage> | undefined, extra = {}) =>
  new LocalDataSource({ storage, today: () => today, generateId: () => 'new-id', events: eventHub(), ...extra })

describe('LocalDataSource', () => {
  it('seeds and saves the 18 fictional devices on first use', async () => {
    const storage = memoryStorage()
    const local = source(storage)
    expect(await local.listAssets()).toHaveLength(18)
    expect(await local.health()).toEqual({ storage: 'ok' })
    expect(JSON.parse(storage.data.get(storageKey)!)).toMatchObject({ version: 2 })
  })

  it('creates, updates, and deletes through the shared validator and saves each change', async () => {
    const storage = memoryStorage()
    const local = source(storage)
    const created = await local.createAsset(draft)
    expect(created).toMatchObject({ id: 'new-id', name: 'Volunteer Laptop', demo: false })
    const updated = await local.updateAsset('new-id', { ...draft, owner: 'Outreach' })
    expect(updated.owner).toBe('Outreach')
    expect(JSON.parse(storage.data.get(storageKey)!).assets[0].owner).toBe('Outreach')
    await local.deleteAsset('new-id')
    expect(await local.listAssets()).toHaveLength(18)
    await expect(local.createAsset({ ...draft, name: '' })).rejects.toMatchObject({ code: 'validation' })
  })

  it('maps missing records and capacity to data error codes with the v1 messages', async () => {
    const local = source(memoryStorage())
    const missing = local.deleteAsset('missing')
    await expect(missing).rejects.toBeInstanceOf(DataError)
    await expect(missing).rejects.toMatchObject({ code: 'not_found', message: 'This device is no longer in the inventory.' })
    const tooMany = Array.from({ length: maxAssets }, (_, index) => ({ ...draft, name: `Device ${index}` }))
    await expect(local.importAssets(tooMany)).rejects.toMatchObject({ code: 'capacity' })
    expect(await local.listAssets()).toHaveLength(18)
  })

  it('rereads storage before a write, so a change saved by another tab is kept', async () => {
    const storage = memoryStorage()
    const local = source(storage)
    const otherTab = makeDemoAssets(today).slice(0, 2)
    storage.data.set(storageKey, JSON.stringify({ version: 2, assets: otherTab, followUps: [] }))
    await local.createAsset(draft)
    expect((await local.listAssets()).map(({ id }) => id)).toEqual(['new-id', 'demo-1', 'demo-2'])
  })

  it('keeps changes in memory and reports it when storage cannot be written', async () => {
    const local = source(memoryStorage(undefined, { failWrites: true }))
    expect(await local.health()).toEqual({ storage: 'unavailable' })
    await local.createAsset(draft)
    expect(await local.listAssets()).toHaveLength(19)
  })

  it('preserves unreadable saved records until a demo reset is confirmed', async () => {
    const storage = memoryStorage('{not json')
    const local = source(storage)
    expect(await local.health()).toEqual({ storage: 'invalid' })
    await local.createAsset(draft)
    expect(storage.data.get(storageKey)).toBe('{not json')
    await local.resetDemo()
    expect(await local.health()).toEqual({ storage: 'ok' })
    expect(JSON.parse(storage.data.get(storageKey)!).assets).toHaveLength(18)
  })

  it('follows changes made in another tab and ignores other keys and other storage areas', () => {
    const storage = memoryStorage()
    const events = eventHub()
    const local = source(storage, { events })
    let notified = 0
    const stop = local.subscribe(() => { notified++ })
    storage.data.set(storageKey, JSON.stringify({ version: 2, assets: makeDemoAssets(today).slice(0, 1), followUps: [] }))
    events.emit({ storageArea: storage as unknown as Storage, key: 'unrelated' })
    events.emit({ storageArea: {} as Storage, key: storageKey })
    expect(notified).toBe(0)
    events.emit({ storageArea: storage as unknown as Storage, key: storageKey })
    expect(notified).toBe(1)
    expect(local.snapshot().assets).toHaveLength(1)
    stop()
    expect(events.size).toBe(0)
  })

  it('never writes when only reading', async () => {
    const storage = memoryStorage()
    const local = source(storage)
    const saved = storage.data.get(storageKey)
    await local.listAssets()
    await local.listFindingHistory()
    await local.health()
    expect(storage.data.get(storageKey)).toBe(saved)
  })
  it('migrates the v1 snapshot once and leaves its exact bytes intact after edits and reset', async () => {
    const storage = memoryStorage()
    const legacy = JSON.stringify({ version: 1, assets: [{ ...makeDemoAssets(today)[0], name: 'Capstone record' }] }, null, 2)
    storage.data.set(legacyKey, legacy)
    const local = source(storage)
    expect(await local.listAssets()).toMatchObject([{ name: 'Capstone record' }])
    expect(await local.listFollowUps()).toEqual([])
    await local.updateAsset('demo-1', draft)
    expect(await source(storage).listAssets()).toMatchObject([{ name: draft.name }])
    await local.resetDemo()
    expect(storage.data.get(legacyKey)).toBe(legacy)
    expect(await local.listFollowUps()).toHaveLength(3)
  })

  it('rejects stale or duplicate tasks and cleans up with device deletion in one write', async () => {
    const storage = memoryStorage()
    const first = source(storage)
    const second = source(storage)
    const input = { assetId: 'demo-4', category: 'endpoint' as const, assignedTo: null, dueOn: null, note: '  Plan a check  ' }
    const [created, duplicate] = await Promise.allSettled([first.createFollowUp(input), second.createFollowUp(input)])
    expect(duplicate).toMatchObject({ status: 'rejected', reason: { code: 'conflict' } })
    if (created.status !== 'fulfilled') throw created.reason
    const task = created.value
    expect(task).toMatchObject({ status: 'open', note: 'Plan a check', version: 1 })
    await first.updateFollowUp(task.id, task.version, { status: 'done' })
    await expect(second.updateFollowUp(task.id, task.version, { status: 'blocked' })).rejects.toMatchObject({ code: 'conflict' })
    await second.createFollowUp(input)
    await expect(first.updateFollowUp(task.id, task.version + 1, { status: 'open' })).rejects.toMatchObject({ code: 'conflict' })
    await expect(first.createFollowUp({ ...input, category: 'patch' })).rejects.toMatchObject({ code: 'conflict' })
    await first.deleteAsset(input.assetId)
    const saved = JSON.parse(storage.data.get(storageKey)!)
    expect(saved.assets.map(({ id }: { id: string }) => id)).not.toContain(input.assetId)
    expect(saved.followUps.map(({ assetId }: { assetId: string }) => assetId)).not.toContain(input.assetId)
  })

  it('validates follow-up fields before writing and leaves existing tasks intact on failure', async () => {
    const storage = memoryStorage()
    const local = source(storage)
    const before = storage.data.get(storageKey)
    const input = { assetId: 'demo-4', category: 'endpoint' as const, assignedTo: null, dueOn: null, note: '' }
    await expect(local.createFollowUp({ ...input, dueOn: '2026-02-30' })).rejects.toMatchObject({ code: 'validation' })
    await expect(local.createFollowUp({ ...input, assignedTo: 'unlisted' })).rejects.toMatchObject({ code: 'validation' })
    await expect(local.createFollowUp({ ...input, note: 'é'.repeat(601) })).rejects.toMatchObject({ code: 'validation' })
    expect(storage.data.get(storageKey)).toBe(before)
  })

  it('initializes existing v2 records without backdating the finding and keeps history through resolution and reopening', async () => {
    const recorded = makeDemoAssets(today)[0]
    const storage = memoryStorage(JSON.stringify({ version: 2, assets: [recorded], followUps: [] }))
    const first = today + 'T10:00:00.000Z'
    let now = first
    const local = source(storage, { now: () => now })
    const patch = async (adapter = local) => (await adapter.listFindingHistory()).find(({ category }) => category === 'patch')!
    expect(await patch()).toMatchObject({ firstRecordedAt: first, changedAt: first, resolvedAt: null })
    expect(findingHistoryState(await patch(), today)).toBe('new')
    expect(findingHistoryState(await patch(), dateDaysAgo(today, -7))).toBe('ongoing')

    now = today + 'T11:00:00.000Z'
    const task = await local.createFollowUp({ assetId: recorded.id, category: 'patch', assignedTo: null, dueOn: null, note: '' })
    await local.updateFollowUp(task.id, task.version, { status: 'done' })
    expect((await patch()).changedAt).toBe(first)
    await local.updateAsset(recorded.id, { ...recorded, patch: 'Up to date' })
    expect(await patch()).toMatchObject({ firstRecordedAt: first, changedAt: now, resolvedAt: now })

    const loaded = source(storage, { now: () => now })
    expect(findingHistoryState(await patch(loaded), today)).toBe('resolved')
    // Same timestamp still records the lifecycle transition; it does not invent a later time.
    await loaded.updateAsset(recorded.id, recorded)
    expect(await patch(loaded)).toMatchObject({ firstRecordedAt: first, changedAt: now, resolvedAt: null })
    expect(findingHistoryState(await patch(loaded), today)).toBe('reopened')
    await loaded.deleteAsset(recorded.id)
    expect(await loaded.listFindingHistory()).toEqual([])
  })

  it('observes a review becoming overdue on UTC rollover without backdating it', async () => {
    let day = today
    const storage = memoryStorage(JSON.stringify({ version: 2, assets: [
      { ...makeDemoAssets(today)[0], reviewed: dateDaysAgo(today, 90) },
    ], followUps: [] }))
    const local = source(storage, { today: () => day, now: () => day + 'T12:00:00.000Z' })
    expect((await local.listFindingHistory()).some(({ category }) => category === 'review')).toBe(false)
    day = dateDaysAgo(today, -3)
    expect((await local.listFindingHistory()).find(({ category }) => category === 'review')).toMatchObject({
      firstRecordedAt: day + 'T12:00:00.000Z', resolvedAt: null,
    })
  })

})
