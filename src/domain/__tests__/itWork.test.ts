import { describe, expect, it } from 'vitest'
import { compareWork, inWorkView } from '../itWork'
import type { WorkTicket } from '../itWork'

const today = '2026-11-22'
const ticket: WorkTicket = {
  id: 'ticket', title: 'Prepare laptop', description: 'Load the checkout app.',
  category: null, workCategory: 'setup', priority: 'normal', assetId: null, archivedDevice: null,
  status: 'open', assignedTo: 'worker', dueOn: null, note: '', version: 1,
  createdAt: '2026-10-01T12:00:00Z', updatedAt: '2026-11-22T12:00:00Z', completedAt: null,
}

describe('IT Work views', () => {
  it('uses completion time for recent work and puts reopened work back in the active queue', () => {
    const oldCompletion = { ...ticket, status: 'done', completedAt: '2026-10-02T12:00:00Z' } as const
    expect(inWorkView(oldCompletion, 'recent', 'worker', today)).toBe(false)
    expect(inWorkView({ ...oldCompletion, completedAt: ticket.updatedAt }, 'recent', 'worker', today)).toBe(true)
    expect(inWorkView(ticket, 'recent', 'worker', today)).toBe(false)
    expect(inWorkView(ticket, 'mine', 'worker', today)).toBe(true)
    expect(inWorkView(ticket, 'mine', 'another worker', today)).toBe(false)
  })

  it('keeps the in-progress and completed queues distinct from all open work', () => {
    const items: WorkTicket[] = [
      ticket, { ...ticket, id: 'started', status: 'in_progress' }, { ...ticket, id: 'complete', status: 'done' },
    ]
    const matching = (view: Parameters<typeof inWorkView>[1]) =>
      items.filter((item) => inWorkView(item, view, 'worker', today)).map(({ id }) => id)
    expect(matching('active')).toEqual(['ticket', 'started'])
    expect(matching('progress')).toEqual(['started'])
    expect(matching('done')).toEqual(['complete'])
  })

  it('puts overdue work first and prioritizes high priority within the remaining queue', () => {
    const items: WorkTicket[] = [
      { ...ticket, id: 'normal' },
      { ...ticket, id: 'completed', status: 'done', dueOn: '2026-11-20', completedAt: ticket.updatedAt },
      { ...ticket, id: 'overdue', priority: 'low', dueOn: '2026-11-21' },
      { ...ticket, id: 'high', priority: 'high', dueOn: today },
    ]
    expect(items.filter((item) => inWorkView(item, 'overdue', 'worker', today)).map(({ id }) => id)).toEqual(['overdue'])
    expect(items.sort((a, b) => compareWork(a, b, today)).map(({ id }) => id)).toEqual(['overdue', 'high', 'normal', 'completed'])
  })
})
