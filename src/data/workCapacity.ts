export const workCapacityMessages = {
  active_ticket_limit: 'The active Work queue is full. Complete an open ticket before adding or reopening work.',
  creator_active_limit: 'This ticket creator has reached their active ticket limit. Complete one of their open tickets to free space.',
  retained_ticket_limit: 'This workspace has reached its retained ticket limit. Contact the workspace operator.',
  org_note_limit: 'This workspace has reached its progress note limit. Contact the workspace operator.',
  ticket_note_limit: 'This ticket has reached its progress note limit. Contact the workspace operator if more space is needed.',
  work_audit_limit: 'This workspace has reached its Work history limit. Contact the workspace operator.',
  work_configuration_required: 'Changes are restricted until the workspace operator configures capacity.',
  workspace_writes_paused: 'The workspace operator has paused changes. Recovery actions are still available.',
} as const

export function workCapacityMessage(detail?: string) {
  return detail && Object.hasOwn(workCapacityMessages, detail)
    ? workCapacityMessages[detail as keyof typeof workCapacityMessages]
    : 'Workspace capacity is unavailable. Contact the workspace operator.'
}

const rateMessages = {
  daily_changes: 'The daily change allowance is exhausted. Try again after midnight UTC.',
  daily_registrations: 'The daily device registration allowance is exhausted. Try again after midnight UTC.',
  daily_ticket_transitions: 'This ticket has reached its daily status-change allowance. Try again after midnight UTC.',
} as const

export function workspaceRateMessage(detail?: string) {
  return detail && Object.hasOwn(rateMessages, detail)
    ? rateMessages[detail as keyof typeof rateMessages]
    : 'Too many changes were submitted. Wait a moment, then try again.'
}

export function canRetryWorkStatus(message: string, closing: boolean) {
  if (message === workCapacityMessages.org_note_limit || message === workCapacityMessages.ticket_note_limit) return true
  return closing && [workCapacityMessages.work_audit_limit, workCapacityMessages.work_configuration_required,
    workCapacityMessages.workspace_writes_paused, workspaceRateMessage('daily_changes'), workspaceRateMessage()].includes(message)
}
