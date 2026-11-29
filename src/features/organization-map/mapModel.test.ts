import { describe, expect, it } from 'vitest'
import { emptyAsset } from '../../domain/assets'
import type { FindingHistory } from '../../domain/findingHistory'
import type { FollowUp } from '../../domain/followUps'
import { classifyStatus, getFindings } from '../../domain/security'
import { filterGroups, findingSummary, groupDevices, placeMapLabels, taskSummary } from './mapModel'
import { layoutOrbit } from './orbitModel'

const today = '2026-11-22'
const people = [{ id: 'worker-a', displayName: 'Jamie Rivera' }]
const base = { ...emptyAsset, demo: false, endpoint: 'Enabled', patch: 'Overdue', backup: 'Enabled', reviewed: today } as const
const records = [
  { ...base, id: 'device-a', name: 'Intake Laptop', owner: 'Programs', assignedTo: people[0].id },
  { ...base, id: 'device-b', name: 'Loaner', owner: 'Programs', assignedTo: null },
  { ...base, id: 'device-c', name: 'Spare', owner: '', assignedTo: 'unavailable-worker' },
]
const rows = records.map((asset) => {
  const findings = getFindings(asset, today)
  return { asset, findings, status: classifyStatus(findings) }
})
const observation: FindingHistory = {
  assetId: 'device-a', category: 'patch', firstRecordedAt: '2026-11-21T10:00:00Z', changedAt: '2026-11-21T10:00:00Z',
  resolvedAt: null, reopened: false, evidence: '[]',
}
const task: FollowUp = {
  id: 'task-a', assetId: 'device-a', category: 'patch', status: 'open', assignedTo: people[0].id, dueOn: null,
  note: '', version: 1, createdAt: observation.changedAt, updatedAt: observation.changedAt,
}
const tasks = [task, { ...task, id: 'task-b', status: 'done' }] satisfies FollowUp[]
const history = [observation, { ...observation, assetId: 'device-b', firstRecordedAt: '2026-10-21T10:00:00Z' },
  { ...observation, assetId: 'device-c', resolvedAt: observation.changedAt }]

describe('Organization Map record relationships', () => {
  it('groups by recorded owner or device assignee independently', () => {
    const assignments = groupDevices(rows, people, tasks, history, today, false, 'assignment')
    expect(assignments.map(({ id, devices }) => [id, devices.length])).toEqual([
      ['worker-a', 1], ['unavailable', 1], ['unassigned', 1],
    ])
    const owners = groupDevices(rows, people, tasks, history, today, false, 'owner')
    expect(owners.map(({ id, devices }) => [id, devices.length])).toEqual([['owner:Programs', 2], ['owner-unknown', 1]])
    // Every device is on the orbit, in its own group's sector, at default zoom.
    const orbit = layoutOrbit(owners, { teams: true })
    expect(orbit.sectors.map(({ group, marks }) => [group.id, marks.map(({ device }) => device.asset.id)])).toEqual([
      ['owner:Programs', ['device-a', 'device-b']], ['owner-unknown', ['device-c']],
    ])
    expect(filterGroups(owners, 'programs intake', 'attention', 'all', false)[0]?.devices).toHaveLength(1)
  })

  it('uses the recorded lifecycle only for matching active findings and counts both task states', () => {
    const devices = groupDevices(rows, people, tasks, history, today, false, 'owner').flatMap((group) => group.devices)
    expect(devices.map(findingSummary)).toEqual(['1 finding (1 new)', '1 finding (1 ongoing)', '1 finding'])
    expect(taskSummary(devices[0])).toBe('1 open follow-up · 1 completed follow-up')
  })

  it('excludes owner and member labels from limited grouping and search even if present in input', () => {
    const groups = groupDevices(rows, people, tasks, history, today, true, 'owner')
    // Viewers group by device type, which their projection includes, never by keeper, owner or holder.
    expect(groups.map(({ id, name, kind }) => [id, name, kind])).toEqual([['type:Laptop', 'Laptops', 'type']])
    expect(groups[0].devices.every(({ openTasks, completedTasks }) => openTasks === 0 && completedTasks === 0)).toBe(true)
    for (const query of ['Programs', 'Jamie Rivera']) expect(filterGroups(groups, query, 'all', 'all', true)).toEqual([])
    expect(filterGroups(groups, 'Intake Laptop', 'attention', 'all', true)[0]?.devices).toHaveLength(1)
  })
})

describe('Organization label placement', () => {
  it('keeps labels clear of each other and of glyphs, inside the frame, and drops what cannot fit', () => {
    const at = { x: 0, y: 0 }
    const labels = placeMapLabels([
      { id: 'a', name: 'Avery Worker', detail: '3 with gaps', at, radius: 16, font: 13, hub: true },
      { id: 'b', name: 'Second label', at, radius: 16, font: 13 },
      { id: 'c', name: 'Third label', at, radius: 16, font: 13 },
      { id: 'd', name: 'Fourth label', at, radius: 16, font: 13 },
      { id: 'e', name: 'Fifth label', at, radius: 16, font: 13 },
    ], 1, { left: -200, right: 200, top: -200, bottom: 200 })
    expect([...labels.keys()]).toEqual(['a', 'b', 'c', 'd'])
    expect(labels.get('a')).toEqual({ x: 0, y: expect.any(Number), anchor: 'middle' })
    expect(labels.get('a')!.y).toBeGreaterThan(16)
    const framed = placeMapLabels([{ id: 'edge', name: 'Edge device', at: { x: 190, y: 0 }, radius: 6, font: 12, slots: ['start', 'end'] }],
      1, { left: -200, right: 200, top: -200, bottom: 200 })
    expect(framed.get('edge')?.anchor).toBe('end')
  })
})
