import { describe, expect, it } from 'vitest'
import { emptyAsset } from '../../domain/assets'
import type { Asset } from '../../domain/assets'
import { classifyStatus, getFindings } from '../../domain/security'
import { filterGroups, groupDevices } from './mapModel'
import { layoutOrbit, orbitRadii, orbitRules, radialSlots, sectorSummary } from './orbitModel'

const today = '2026-11-27'
const members = [{ id: 'keeper-a', displayName: 'Avery Worker' }, { id: 'keeper-b', displayName: 'Sam Patel' }]
const states = [
  { endpoint: 'Enabled', patch: 'Up to date', backup: 'Enabled' },
  { endpoint: 'Enabled', patch: 'Overdue', backup: 'Enabled' },
  { endpoint: 'Unknown', patch: 'Up to date', backup: 'Enabled' },
] as const

function organization(count: number, keeperOf = (i: number) => [members[0].id, members[1].id, null][i % 3]) {
  return Array.from({ length: count }, (_, i) => {
    const asset: Asset = {
      ...emptyAsset, ...states[i % 3], id: `device-${i}`, name: `Device ${String(i).padStart(3, '0')}`, demo: false,
      type: i % 4 ? 'Laptop' : 'Mobile', owner: ['Programs', 'Front Desk', ''][i % 3 === 0 ? i % 2 : 2], reviewed: today,
      assignedTo: keeperOf(i),
      custody: i % 7 === 0 ? { id: i, status: i % 14 ? 'issued' : 'return_requested', holder: `Holder ${i}` } : undefined,
    }
    const findings = getFindings(asset, today)
    return { asset, findings, status: classifyStatus(findings) }
  })
}

const orbitOf = (count: number, limited = false, keeperOf?: (i: number) => string | null) =>
  layoutOrbit(groupDevices(organization(count, keeperOf), members, [], [], today, limited, 'assignment'), { teams: !limited })

describe('Organization orbit', () => {
  it('shows every device at default zoom with arc length equal to each keeper’s share', () => {
    for (const count of [2, 36, 80, 200, 240]) {
      const orbit = orbitOf(count)
      expect(orbit.aggregated).toBe(false)
      expect(orbit.sectors.reduce((sum, { marks }) => sum + marks.length, 0)).toBe(count)
      const span = orbit.sectors.reduce((sum, { start, end }) => sum + end - start, 0)
      for (const sector of orbit.sectors) {
        expect((sector.end - sector.start) / span).toBeCloseTo(sector.group.devices.length / count, 6)
        for (const { angle, at } of sector.marks) {
          expect(angle).toBeGreaterThanOrEqual(sector.start)
          expect(angle).toBeLessThanOrEqual(sector.end)
          expect(Math.hypot(at.x, at.y)).toBeCloseTo(orbitRadii.ring, 6)
        }
      }
    }
  })

  it('orders each sector by recorded gaps, then unknown, then clear', () => {
    const order = { attention: 0, unknown: 1, healthy: 2 }
    for (const sector of orbitOf(36).sectors) {
      const ranks = sector.marks.map(({ device }) => order[device.status])
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    }
  })

  it('makes marks individually selectable up to 80 devices and aggregates above 240', () => {
    expect(orbitOf(80).selectable).toBe(true)
    expect(orbitOf(81).selectable).toBe(false)
    expect(orbitOf(240).aggregated).toBe(false)
    const large = orbitOf(orbitRules.aggregateAbove + 20)
    expect(large.aggregated).toBe(true)
    expect(large.sectors.every(({ marks }) => marks.length === 0)).toBe(true)
    // Staff sectors split into team bands that account for every device.
    const keeper = large.sectors.find(({ group }) => group.id === 'keeper-a')!
    expect(keeper.bands.map(({ name }) => name)).toEqual(['Front Desk', 'Programs', 'Team not recorded'].filter((name) =>
      keeper.group.devices.some(({ asset }) => (asset.owner || 'Team not recorded') === name)))
    expect(large.sectors.flatMap(({ bands }) => bands).reduce((sum, { counts }) =>
      sum + counts.attention + counts.unknown + counts.healthy, 0)).toBe(260)
  })

  it('keeps a Viewer orbit to device types, including when it aggregates', () => {
    const viewer = orbitOf(260, true)
    expect(viewer.sectors.map(({ group }) => group.name)).toEqual(['Laptops', 'Mobile devices'])
    expect(viewer.sectors.flatMap(({ bands }) => bands.map(({ name }) => name))).toEqual(['Laptops', 'Mobile devices'])
    const text = JSON.stringify(viewer.sectors.map(({ group, bands }) => [group.id, group.name, bands]))
    expect(text).not.toMatch(/Avery|Sam Patel|Programs|Front Desk|Holder/)
    expect(sectorSummary(viewer.sectors[0], 260, true)).not.toMatch(/issued/)
  })

  it('makes unassigned devices explicit and keeps the layout stable while filtering', () => {
    const orbit = orbitOf(9)
    expect(orbit.sectors.map(({ group }) => [group.id, group.kind])).toEqual([
      ['keeper-a', 'member'], ['keeper-b', 'member'], ['unassigned', 'unassigned'],
    ])
    const groups = groupDevices(organization(9), members, [], [], today, false, 'assignment')
    expect(filterGroups(groups, 'Holder 7', 'all', 'all', false).flatMap(({ devices }) => devices.map(({ asset }) => asset.id))).toEqual(['device-7'])
    expect(filterGroups(groups, 'Holder 7', 'all', 'all', true)).toEqual([])
  })

  it('keeps crowded keeper nodes apart without reordering them', () => {
    const orbit = orbitOf(200, false, (i) => i < 196 ? members[0].id : i < 198 ? members[1].id : null)
    const angles = orbit.sectors.map(({ angle }) => angle)
    expect(angles).toEqual([...angles].sort((a, b) => a - b))
    for (let i = 1; i < angles.length; i++) expect((angles[i] - angles[i - 1]) * orbitRadii.keeper).toBeGreaterThan(38)
  })

  it('points device labels outward and keeper labels inward', () => {
    expect(radialSlots(0, true)[0]).toBe('start')
    expect(radialSlots(Math.PI, true)[0]).toBe('end')
    expect(radialSlots(Math.PI / 2, false)[0]).toBe('above')
  })
})
