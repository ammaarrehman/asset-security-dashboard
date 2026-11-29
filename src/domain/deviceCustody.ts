import type { WorkspaceRole } from './followUps'

export const custodyLabels = {
  unrecorded: 'No handoff recorded',
  issued: 'Issued',
  return_requested: 'Return requested',
  returned: 'Returned',
} as const

export type CustodyStatus = keyof typeof custodyLabels
export type RecordedCustodyStatus = Exclude<CustodyStatus, 'unrecorded'>
export type HolderKind = 'employee' | 'volunteer'
export type CustodySummary = { id: number | null; status: RecordedCustodyStatus; holder: string | null }
export type CustodyEntry = {
  id: number
  holder: string
  kind: HolderKind
  handedOffOn: string
  note: string
  requestedAt: string | null
  returnedOn: string | null
}
export type CustodyChange =
  | { action: 'issued'; on: string; holder: string; kind: HolderKind; note: string }
  | { action: 'return_requested' }
  | { action: 'returned'; on: string }

export function custodyLabel(custody?: CustodySummary) {
  return custodyLabels[custody?.status ?? 'unrecorded']
}

/** The device is with someone: issued, or issued with a return requested. */
export function isOutstanding(custody?: CustodySummary) {
  return custody?.status === 'issued' || isReturnRequested(custody)
}

/** A return was requested and not yet recorded. A subset of outstanding devices. */
export function isReturnRequested(custody?: CustodySummary) {
  return custody?.status === 'return_requested'
}

export function mayRecordReturn(asset: { custody?: CustodySummary; assignedTo?: string | null }, scope?: { role: WorkspaceRole; user: string }) {
  return !!scope && isOutstanding(asset.custody) && (scope.role === 'admin' || (scope.role === 'worker' && asset.assignedTo === scope.user))
}
