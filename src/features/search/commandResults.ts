import { mayRecordReturn } from '../../domain/deviceCustody'
import { categoryLabel, followUpLabels, roleLabels } from '../../domain/followUps'
import type { Member, WorkspaceRole } from '../../domain/followUps'
import type { FindingHistory } from '../../domain/findingHistory'
import type { AssetView } from '../../domain/insights'
import { workCategories } from '../../domain/itWork'
import type { WorkTicket } from '../../domain/itWork'
import type { Category } from '../../domain/security'

const groupNames = ['Devices', 'Findings', 'Tickets', 'People', 'Actions', 'Go to'] as const
type Group = typeof groupNames[number]
type Target =
  | { page: string }
  | { device: string; finding?: Category; returnDevice?: boolean }
  | { dialog: 'add' | 'import' }

export type Command = {
  id: string; group: Group; label: string; description?: string; keywords?: string; target: Target
}
export type SearchScope = { role: WorkspaceRole; user: string }
type SearchRecords = { rows: readonly AssetView[]; history: readonly FindingHistory[]; tickets: readonly WorkTicket[]; members: readonly Member[] }
export type Destination = { label: string; to: string }
const makePath = (page: string, values: Record<string, string>) => page + '?' + new URLSearchParams(values)

export function commandIndex({ rows, history, tickets, members }: SearchRecords, scope?: SearchScope) {
  const results: Command[] = []
  const devices = new Map(rows.map(({ asset }) => [asset.id, asset]))
  const active = new Set<string>()
  const operations = !!scope && scope.role !== 'viewer'
  const canAdd = !scope || scope.role === 'admin'
  if (canAdd) {
    results.push(
      { id: 'add', group: 'Actions', label: 'Add device', keywords: 'new create inventory', target: { dialog: 'add' } },
      { id: 'import', group: 'Actions', label: 'Import CSV', keywords: 'upload inventory', target: { dialog: 'import' } },
    )
  }
  if (operations) results.push({ id: 'new-ticket', group: 'Actions', label: 'New ticket', keywords: 'create work', target: { page: '/work?new=maintenance' } })

  for (const { asset, findings } of rows) {
    const description = [asset.type, asset.os, operations && asset.assetTag].filter(Boolean).join(' · ')
    results.push({ id: 'device:' + asset.id, group: 'Devices', label: asset.name, description, target: { device: asset.id } })
    if (mayRecordReturn(asset, scope)) results.push({
      id: 'return:' + asset.id, group: 'Actions', label: 'Record return', description: asset.name,
      keywords: 'custody handoff check in', target: { device: asset.id, returnDevice: true },
    })
    for (const item of findings) {
      const id = `finding:${asset.id}:${item.category}`
      active.add(id)
      results.push({
        id, group: 'Findings', label: item.title,
        description: asset.name + (item.kind === 'gap' ? ' · Recorded gap' : ' · Needs verification'),
        keywords: categoryLabel(item.category),
        target: { device: asset.id, finding: item.category },
      })
    }
  }
  for (const entry of history) {
    const id = `finding:${entry.assetId}:${entry.category}`
    if (active.has(id) || (!entry.resolvedAt && !entry.archive)) continue
    const name = entry.archive?.name ?? devices.get(entry.assetId)?.name
    if (!name) continue
    results.push({
      id, group: 'Findings', label: categoryLabel(entry.category),
      description: name + (entry.archive ? ' · Archived device' : ' · Resolved in record'),
      target: { page: makePath('/findings', { category: entry.category, state: entry.archive ? 'archived' : 'resolved', q: name }) },
    })
  }
  if (operations) {
    for (const ticket of tickets) {
      const related = devices.get(ticket.assetId ?? '')?.name ?? ticket.archivedDevice?.name
      results.push({
        id: 'ticket:' + ticket.id, group: 'Tickets', label: ticket.title,
        description: [workCategories[ticket.workCategory], related, followUpLabels[ticket.status]].filter(Boolean).join(' · '),
        target: { page: makePath('/work', { ticket: ticket.id }) },
      })
    }
    for (const member of members.filter(({ role }) => role !== 'viewer')) results.push({
      id: 'member:' + member.id, group: 'People', label: member.displayName,
      description: (member.role ? roleLabels[member.role] : 'Member') + ' · View devices as record keeper',
      keywords: 'people', target: { page: makePath('/devices', { assignee: member.id }) },
    })
  }
  return results
}

const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase()
const perGroup = 6

/** Synchronous ranking against a single organization snapshot. Free-text notes and holder identities are never indexed. */
export function commandResults(index: readonly Command[], destinations: readonly Destination[], query: string) {
  const phrase = fold(query.trim())
  const terms = phrase.split(/\s+/).filter(Boolean)
  const navigation: Command[] = destinations.map(({ to, label }) => ({ id: 'page:' + to, group: 'Go to', label,
    target: { page: to } }))
  const groups = new Map<Group, { command: Command; score: number }[]>()
  for (const command of [...index, ...navigation]) {
    if (!phrase && command.group !== 'Go to' && (command.group !== 'Actions' || 'device' in command.target)) continue
    const label = fold(command.label)
    const text = [label, fold(command.description ?? ''), fold(command.keywords ?? '')].join(' ')
    if (terms.some((term) => !text.includes(term))) continue
    const score = label === phrase ? 0 : label.startsWith(phrase) ? 1 : label.includes(phrase) ? 2 : 3
    const group = groups.get(command.group)
    if (group) group.push({ command, score })
    else groups.set(command.group, [{ command, score }])
  }
  return groupNames.flatMap((label) => {
    const group = groups.get(label)
    if (!group?.length) return []
    group.sort((a, b) => a.score - b.score)
    return [{ label, total: group.length, commands: group.slice(0, !phrase && label === 'Go to' ? group.length : perGroup).map(({ command }) => command) }]
  })
}
