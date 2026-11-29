import type { RecordKey } from './insights'

export type EvidenceProvenance = {
  source: 'manual' | 'csv'
  recordedAt?: string
  recordedBy?: string
  observedOn?: string
}
export type DeviceProvenance = Partial<Record<RecordKey, EvidenceProvenance>>

export const evidenceSourceLabels = { manual: 'Manually recorded', csv: 'Imported from CSV' } as const
