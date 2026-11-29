import type { FindingEvent, FindingHistory } from '../domain/findingHistory'
import type { ArchivedDevice, Asset, AssetInput } from '../domain/assets'
import type { FollowUp, FollowUpFields, Member, NewFollowUp } from '../domain/followUps'
import type { CustodyChange, CustodyEntry, CustodySummary } from '../domain/deviceCustody'
import type { WorkActivity, WorkTicket } from '../domain/itWork'

export type DeviceRecordEvent = { id: string; at: string; actor: string | null; action: string }

export type DataErrorCode =
  | 'validation' | 'forbidden' | 'not_found' | 'conflict'
  | 'capacity' | 'unauthenticated' | 'unavailable'

export const staleWriteMessage = 'This record changed. Close the editor and reopen the latest version before saving again.'

/** A failure a data source reports to the interface. The message is safe to show to the user. */
export class DataError extends Error {
  readonly code: DataErrorCode
  constructor(code: DataErrorCode, message: string) {
    super(message)
    this.name = 'DataError'
    this.code = code
  }
}

/**
 * Where records are kept, and whether that store is working. "unavailable" storage keeps changes in
 * memory for the session; "invalid" means saved records could not be read and are preserved untouched.
 */
export type SourceHealth = { storage: 'ok' | 'unavailable' | 'invalid' }

/**
 * The only way the interface reads or changes records. The demo build supplies LocalDataSource
 * (browser storage); the workspace build supplies a backend adapter. Components never import a store.
 *
 * The follow-up version protects a draft from overwriting a newer edit.
 */
export interface DataSource {
  readonly mode: 'demo' | 'workspace'
  readonly reviewWindow?: number
  listArchivedDevices?(): Promise<ArchivedDevice[]>
  deviceAudit?(assetId: string, before?: Pick<DeviceRecordEvent, 'id' | 'at'>): Promise<{ entries: DeviceRecordEvent[]; next?: Pick<DeviceRecordEvent, 'id' | 'at'> }>
  findingEvents?(assetId: string, before?: Pick<FindingEvent, 'id' | 'at'>): Promise<{ entries: FindingEvent[]; next?: FindingEvent }>
  workActivity?(id: string, before?: Pick<WorkActivity, 'id' | 'at'>): Promise<{ entries: WorkActivity[]; next?: WorkActivity }>
  listAssets(): Promise<Asset[]>
  listFindingHistory(): Promise<FindingHistory[]>
  listFollowUps(): Promise<FollowUp[]>
  listWork?(): Promise<WorkTicket[]>
  listMembers(): Promise<readonly Member[]>
  createFollowUp(input: NewFollowUp): Promise<FollowUp>
  updateFollowUp(id: string, expectedVersion: number, patch: Partial<FollowUpFields>): Promise<FollowUp>
  health(): Promise<SourceHealth>
  createAsset(input: AssetInput, assignedTo?: string | null): Promise<Asset>
  updateAsset(id: string, input: AssetInput, version?: number, assignedTo?: string | null): Promise<Asset>
  deleteAsset(id: string, version?: number): Promise<void>
  /** All or nothing: either every record is added or none is. Returns the number added. */
  importAssets(inputs: AssetInput[]): Promise<number>
  /** Authenticated workspace only. */
  custodyHistory?(assetId: string, before?: number): Promise<{ entries: CustodyEntry[]; next?: number }>
  changeCustody?(assetId: string, expected: CustodySummary | undefined, change: CustodyChange): Promise<void>
  /** Demo only: replace the records with the fictional demo set. */
  resetDemo?(): Promise<void>
  /** Called when records change outside this session (another tab). Returns an unsubscribe function. */
  subscribe?(listener: () => void): () => void
}
