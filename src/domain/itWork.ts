import { dateDaysAgo } from './assets'
import { isOverdue } from './followUps'
import type { FollowUp, FollowUpFields } from './followUps'
import type { Category } from './security'

export const workCategories = {
  setup: 'Device setup',
  issue: 'Hardware or software issue',
  repair: 'Repair or replacement',
  return: 'Device return',
  maintenance: 'Maintenance',
  security: 'Security remediation',
} as const
export const workPriorities = { low: 'Low', normal: 'Normal', high: 'High' } as const
export type WorkCategory = keyof typeof workCategories
export type WorkPriority = keyof typeof workPriorities
export type TicketFields = FollowUpFields & {
  title: string
  description: string
  workCategory: WorkCategory
  priority: WorkPriority
  assetId: string | null
}
export type WorkTicket = TicketFields & {
  id: string
  category: Category | null
  archivedDevice: { id: string; name: string } | null
  version: number
  createdAt: string
  updatedAt: string
  completedAt: string | null
}
export type WorkActivity = {
  id: number
  at: string | null
  actor: string | null
  action: string
  changes: Record<string, unknown>
  note: string | null
}

export const workViews = {
  mine: 'Mine',
  active: 'All open',
  progress: 'In progress',
  overdue: 'Past due',
  done: 'Done',
  recent: 'Recently completed',
  all: 'All work',
} as const
export type WorkView = keyof typeof workViews
const priorityOrder: Record<WorkPriority, number> = { high: 0, normal: 1, low: 2 }

export function isFindingWork<T extends WorkTicket | FollowUp>(task: T): task is T & FollowUp {
  return task.category !== null && task.assetId !== null
}

export function inWorkView(ticket: WorkTicket, view: WorkView, user: string, today: string) {
  switch (view) {
    case 'active': return ticket.status !== 'done'
    case 'mine': return ticket.status !== 'done' && ticket.assignedTo === user
    case 'progress': return ticket.status === 'in_progress'
    case 'done': return ticket.status === 'done'
    case 'overdue': return isOverdue(ticket, today)
    case 'recent': return ticket.completedAt !== null && ticket.completedAt.slice(0, 10) >= dateDaysAgo(today, 30)
    case 'all': return true
  }
}

export function compareWork(a: WorkTicket, b: WorkTicket, today: string) {
  if (a.completedAt && b.completedAt) return b.completedAt.localeCompare(a.completedAt)
  return Number(a.status === 'done') - Number(b.status === 'done')
    || Number(isOverdue(b, today)) - Number(isOverdue(a, today))
    || priorityOrder[a.priority] - priorityOrder[b.priority]
    || (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31')
    || b.updatedAt.localeCompare(a.updatedAt)
}
