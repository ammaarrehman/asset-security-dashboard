import { fieldLimits, validDate } from './assets'
import { categories } from './security'
import type { Category, Finding } from './security'

export const followUpStatuses = ['open', 'in_progress', 'blocked', 'done'] as const
export type FollowUpStatus = (typeof followUpStatuses)[number]
export const followUpLabels: Record<FollowUpStatus, string> = {
  open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done',
}

export type WorkspaceRole = 'admin' | 'worker' | 'viewer'
export const roleLabels: Record<WorkspaceRole, string> = { admin: 'Admin', worker: 'Worker', viewer: 'Viewer' }
export type Member = { id: string; displayName: string; role?: WorkspaceRole }
export type FollowUpFields = { status: FollowUpStatus; assignedTo: string | null; dueOn: string | null; note: string }
export type NewFollowUp = Omit<FollowUpFields, 'status'> & { assetId: string; category: Category }
export type FollowUp = FollowUpFields & {
  id: string; assetId: string; category: Category; version: number; createdAt: string; updatedAt: string
}

export function validateFollowUp(values: Partial<Record<keyof FollowUpFields, unknown>>, members: readonly Member[]) {
  const { status, assignedTo, dueOn, note } = values
  if (!followUpStatuses.some((value) => value === status)) return { error: 'Choose a follow-up status.' }
  if (assignedTo !== null && !members.some(({ id }) => id === assignedTo)) return { error: 'Choose a listed assignee or leave it unassigned.' }
  if (dueOn !== null && (typeof dueOn !== 'string' || !validDate(dueOn))) return { error: 'Enter a valid due date.' }
  if (typeof note !== 'string' || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(note)) {
    return { error: 'Remove unsupported characters from the note.' }
  }
  if ([...note.trim()].length > fieldLimits.notes) return { error: 'Use at most 600 characters in the note.' }
  return { fields: { status, assignedTo, dueOn, note: note.trim() } as FollowUpFields }
}

export const categoryLabel = (category: Category) => categories.find(({ key }) => key === category)!.label
export const isOverdue = ({ status, dueOn }: FollowUpFields, today: string) => status !== 'done' && dueOn !== null && dueOn < today

export function activeFollowUp(items: readonly FollowUp[], assetId: string, category: Category) {
  return items.find((task) => task.assetId === assetId && task.category === category && task.status !== 'done')
}

export function relatedFollowUp(items: readonly FollowUp[], assetId: string, category: Category) {
  return activeFollowUp(items, assetId, category) ?? items.find((task) => task.assetId === assetId && task.category === category)
}

export function followUpHint(task: Pick<FollowUp, 'status'>, finding?: Finding) {
  if (task.status === 'done' && finding) {
    return finding.kind === 'gap' ? 'Marked done, but the record still shows this gap.' : 'Marked done, but the record still has information to verify.'
  }
  if (task.status !== 'done' && !finding) return 'The finding has cleared. Close this follow-up?'
}
