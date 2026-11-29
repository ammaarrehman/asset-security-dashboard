import type { CustodySummary } from '../../domain/deviceCustody'
import { isOutstanding, isReturnRequested } from '../../domain/deviceCustody'
import type { SecurityStatus } from '../../domain/security'

/**
 * Device marks differ by shape and fill as well as colour: a filled diamond is a recorded gap, an open
 * square is unknown (needs verification), and a filled circle has no gaps recorded.
 */
export function MarkShape({ status, x = 0, y = 0, size }: { status: SecurityStatus; x?: number; y?: number; size: number }) {
  if (status === 'healthy') return <circle className="orbit-mark ok" cx={x} cy={y} r={size * 0.42} strokeWidth={size * 0.08} />
  if (status === 'attention') {
    const h = size * 0.6
    return <path className="orbit-mark gap" d={`M${x} ${y - h}L${x + h} ${y}L${x} ${y + h}L${x - h} ${y}Z`} strokeWidth={size * 0.1} />
  }
  const side = size * 0.7
  return <rect className="orbit-mark unknown" x={x - side / 2} y={y - side / 2} width={side} height={side} strokeWidth={size * 0.17} />
}

/** Filled: issued to a person. Hollow: a return was requested. Nothing: no current handoff. */
export function CustodyDot({ custody, x = 0, y = 0, size }: { custody?: CustodySummary; x?: number; y?: number; size: number }) {
  if (!isOutstanding(custody)) return null
  const requested = isReturnRequested(custody)
  return <circle className="orbit-custody" data-state={requested ? 'requested' : 'issued'} cx={x} cy={y}
    r={size * (requested ? 0.24 : 0.27)} strokeWidth={requested ? size * 0.11 : 0} />
}

export function StatusMark({ status, size = 14 }: { status: SecurityStatus; size?: number }) {
  return <svg className="orbit-key" width={size} height={size} viewBox="-7 -7 14 14" aria-hidden="true" focusable="false">
    <MarkShape status={status} size={11} />
  </svg>
}

export function CustodyMark({ custody, size = 12 }: { custody?: CustodySummary; size?: number }) {
  if (!isOutstanding(custody)) return null
  return <svg className="orbit-key" width={size} height={size} viewBox="-6 -6 12 12" aria-hidden="true" focusable="false">
    <CustodyDot custody={custody} size={18} />
  </svg>
}
