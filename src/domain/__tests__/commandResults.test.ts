import { describe, expect, it } from 'vitest'
import { emptyAsset } from '../assets'
import type { AssetView } from '../insights'
import { getFindings } from '../security'
import { commandIndex, commandResults } from '../../features/search/commandResults'

const base = { ...emptyAsset, demo: false, id: 'desk', name: 'Accueil portable', assignedTo: 'worker', notes: 'Private repair note',
  custody: { id: 1, status: 'issued' as const, holder: 'Fictional holder' } }
const row: AssetView = { asset: base, findings: getFindings(base, '2026-11-27'), status: 'unknown' }
const records = { rows: [row], history: [], tickets: [], members: [{ id: 'worker', role: 'worker' as const, displayName: 'Léa Worker' }] }
const search = (role: 'admin' | 'worker' | 'viewer', value: string, user = 'worker') =>
  commandResults(commandIndex(records, { role, user }), [], value).flatMap(({ commands }) => commands)

describe('command search', () => {
  it('matches accent-insensitively across labels and record context without indexing notes or holders', () => {
    expect(search('admin', 'accueil portable')).toEqual(expect.arrayContaining([expect.objectContaining({ group: 'Devices', label: 'Accueil portable' })]))
    expect(search('admin', 'lea worker')[0]).toMatchObject({ group: 'People', label: 'Léa Worker' })
    expect(search('admin', 'fictional holder')).toEqual([])
    expect(search('admin', 'private repair')).toEqual([])
  })

  it('only offers outstanding returns to admins or the record keeper and excludes operational groups for viewers', () => {
    expect(search('worker', 'record return')[0]).toMatchObject({ target: { device: 'desk', returnDevice: true } })
    expect(search('worker', 'record return', 'someone else')).toEqual([])
    expect(search('viewer', 'worker')).toEqual([])
    expect(search('viewer', 'record return')).toEqual([])
    expect(search('viewer', 'add device')).toEqual([])
  })

  it('shows no device suggestions until typing and limits broad results while retaining the total', () => {
    const rows = Array.from({ length: 12 }, (_, id) => ({ ...row, asset: { ...base, id: String(id), name: `Laptop ${id}` } }))
    const index = commandIndex({ ...records, rows }, { role: 'viewer', user: 'viewer' })
    expect(commandResults(index, [], '')).toEqual([])
    expect(commandResults(index, [], 'laptop')[0]).toMatchObject({ label: 'Devices', total: 12 })
    expect(commandResults(index, [], 'laptop')[0].commands).toHaveLength(6)
  })
})
