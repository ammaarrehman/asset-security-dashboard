import { describe, expect, it } from 'vitest'
import { emptyAsset } from './assets'
import type { Asset } from './assets'
import { buildCoverage, coverageBands, detailedCoverageLimit, homeLifecycle } from './coverage'
import type { FindingHistory } from './findingHistory'
import { buildRelationshipMap } from './insights'
import { classifyStatus, getFindings } from './security'

const today = '2026-11-24'
const row = (id: string, patch: Partial<Asset> = {}, window?: number) => {
  const asset: Asset = { ...emptyAsset, demo: false, id, name: id, owner: 'Intake', endpoint: 'Enabled', patch: 'Up to date',
    backup: 'Enabled', reviewed: today, ...patch }
  const findings = getFindings(asset, today, window)
  return { asset, findings, status: classifyStatus(findings) }
}

describe('recorded coverage', () => {
  it('matches the existing control and review counts, including an organization review window', () => {
    const recent = row('Archive desktop', { type: 'Desktop', reviewed: '2026-10-01' }, 120)
    const overdue = row('Intake laptop', { reviewed: '2026-10-01', endpoint: 'Unknown' }, 30)
    const undated = row('Loan phone', { type: 'Mobile', owner: '', reviewed: '', backup: 'Unknown' })
    const rows = [recent, overdue, undated]
    const teams = buildCoverage(rows, 'team')
    expect(teams.counts).toEqual({ attention: 1, unknown: 1, healthy: 1 })
    expect(teams.table.map(({ label, counts }) => [label, counts])).toEqual([
      ['Intake', { attention: 1, unknown: 0, healthy: 1 }], ['No team recorded', { attention: 0, unknown: 1, healthy: 0 }],
    ])
    for (const { key, ok, gap, unknown } of buildRelationshipMap(rows, 30).records) {
      expect(teams.bands[key]).toEqual({ ok, gap, unknown })
    }
    expect(buildCoverage(rows, 'type').table.map(({ label }) => label)).toEqual(['Desktop', 'Laptop', 'Mobile'])
    expect(teams.groupByDevice.get(overdue.asset.id)?.segments[0].bands).toMatchObject({ reviewed: 'gap', endpoint: 'unknown' })
    expect(buildCoverage([], 'team')).toMatchObject({ count: 0, counts: { attention: 0, unknown: 0, healthy: 0 }, ring: [] })
  })

  it('bounds the visual grouping above 240 devices and keeps all original counts', () => {
    const rows = Array.from({ length: detailedCoverageLimit + 1 }, (_, i) => row(String(i), {
      owner: 'Team ' + i, endpoint: i % 2 ? 'Unknown' : 'Missing',
    }))
    expect(buildCoverage(rows.slice(1), 'team').aggregated).toBe(false)
    const model = buildCoverage(rows, 'team')
    expect(model.aggregated).toBe(true)
    expect(model.ring).toHaveLength(16)
    expect(model.table).toHaveLength(241)
    expect(model.ring.reduce((n, group) => n + group.segments.length, 0)).toBe(241)
    for (const key of coverageBands) {
      for (const state of ['ok', 'gap', 'unknown'] as const) {
        expect(model.ring.reduce((n, group) => n + group.bands[key][state], 0)).toBe(model.bands[key][state])
      }
    }
    expect(model.groupByDevice.get('40')?.label).toBe('Team 40')
  })
})

it('counts visible lifecycle entries using the same active finding keys as Findings', () => {
  const entry = (assetId: string, patch: Partial<FindingHistory> = {}): FindingHistory => ({
    assetId, category: 'endpoint', evidence: '{}', reopened: false, resolvedAt: null,
    firstRecordedAt: '2026-11-18T12:00:00Z', changedAt: '2026-11-18T12:00:00Z', ...patch,
  })
  const rows = [
    row('a', { endpoint: 'Missing' }), row('b', { endpoint: 'Missing' }), row('c'),
    row('d', { endpoint: 'Missing' }), row('e'), row('archived', { endpoint: 'Missing' }),
  ]
  const history = [
    entry('a'), entry('b', { reopened: true, firstRecordedAt: '2026-10-01T10:00:00Z' }),
    entry('c', { resolvedAt: '2026-11-18T12:00:00Z' }),
    entry('d', { firstRecordedAt: '2026-11-05T10:00:00Z' }),
    entry('e', { resolvedAt: '2026-11-17T12:00:00Z' }), entry('outside'),
    entry('archived', { archive: { name: 'Archive entry', at: today } }),
  ]
  expect(homeLifecycle(rows, history, today)).toEqual({ new: 1, reopened: 1, resolved: 1, older: 1 })
})
