import { validDate, validateAsset } from '../../domain/assets'
import type { ArchivedDevice, Asset, AssetInput } from '../../domain/assets'
import type { FollowUp, FollowUpFields, NewFollowUp, WorkspaceRole } from '../../domain/followUps'
import type { FindingEvent, FindingHistory } from '../../domain/findingHistory'
import type { CustodyChange, CustodyEntry, CustodySummary } from '../../domain/deviceCustody'
import { categoryLabel } from '../../domain/followUps'
import { isFindingWork } from '../../domain/itWork'
import type { TicketFields, WorkActivity, WorkTicket } from '../../domain/itWork'
import { recordFields } from '../../domain/insights'
import type { DeviceProvenance } from '../../domain/provenance'
import { DataError, staleWriteMessage } from '../DataSource'
import type { DataSource, DeviceRecordEvent } from '../DataSource'
import { workCapacityMessage, workspaceRateMessage } from '../workCapacity'
import type { WorkspaceClient } from './client'
import type { Database, Json } from './database.types'

type Tables = Database['public']['Tables']
type Device = Tables['assets']['Row']
type Task = Tables['follow_ups']['Row']
export type Organization = { id: string; name: string; review_window_days: number; role: WorkspaceRole }

function jsonObject(value: Json | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function mapEvidence(value: Json): NonNullable<FindingHistory['recordedEvidence']> {
  const evidence = jsonObject(value)
  const fields: NonNullable<FindingHistory['recordedEvidence']> = {}
  for (const { key } of recordFields) {
    const recorded = evidence[key]
    if (typeof recorded === 'string' || recorded === null) fields[key] = recorded
  }
  return fields
}

function mapProvenance(value: Json | undefined): DeviceProvenance {
  const provenance = jsonObject(value)
  const entries: DeviceProvenance = {}
  for (const { key } of recordFields) {
    const { source, recorded_at, recorded_by, observed_on } = jsonObject(provenance[key])
    if (source !== 'manual' && source !== 'csv') continue
    entries[key] = {
      source,
      recordedAt: typeof recorded_at === 'string' && Number.isFinite(Date.parse(recorded_at)) ? recorded_at : undefined,
      recordedBy: typeof recorded_by === 'string' ? recorded_by : undefined,
      observedOn: typeof observed_on === 'string' && validDate(observed_on) ? observed_on : undefined,
    }
  }
  return entries
}

export function result<T>({ data, error, status }: { data: T | null; error: { code: string; details?: string } | null; status: number }): T {
  if (!error) return data as T
  if (status === 401 || error.code === 'PGRST301') throw new DataError('unauthenticated', 'Your session has expired. Sign in again.')
  if (error.code === '42501') throw new DataError('forbidden', 'You no longer have permission to make this change.')
  if (error.code === '40001') throw new DataError('conflict', staleWriteMessage)
  if (error.code === '23505') throw new DataError('conflict', 'A matching record already exists.')
  if (error.code === 'P4201') throw new DataError('validation', 'Record the device return before archiving.')
  if (error.code === 'P4202') throw new DataError('validation', 'This person is already a member of this organization. Manage their access in Members.')
  if (error.code === 'PT429') throw new DataError('capacity', workspaceRateMessage(error.details))
  if (error.code === 'PT409') throw new DataError('capacity', workCapacityMessage(error.details))
  if (status === 400 || status === 409) throw new DataError('validation', 'The workspace rejected this change. Check the fields, assignment, and record limits.')
  throw new DataError('unavailable', 'The workspace could not reach the database. Try again.')
}

export async function listOrganizations(client: WorkspaceClient, user: string, signal: AbortSignal): Promise<Organization[]> {
  const memberships = result(await client.from('memberships').select('org_id,role').eq('user_id', user).abortSignal(signal))
  if (!memberships.length) return []
  const roles = new Map(memberships.map(({ org_id, role }) => [org_id, role]))
  const organizations = result(await client.from('organizations').select('id,name,review_window_days')
    .in('id', [...roles.keys()]).order('name').abortSignal(signal))
  return organizations.flatMap((org) => {
    const role = roles.get(org.id)
    return role ? [{ ...org, role }] : []
  })
}

function mapDevice(row: Pick<Device, 'id' | 'name' | 'type' | 'os' | 'endpoint' | 'patch' | 'backup' | 'reviewed' | 'updated_at'>
  & Partial<Pick<Device, 'owner' | 'notes' | 'version' | 'assigned_to' | 'asset_tag'>> & { provenance?: Json }): Asset {
  return { id: row.id, name: row.name, type: row.type, os: row.os, owner: row.owner ?? '', notes: row.notes ?? '',
    endpoint: row.endpoint, patch: row.patch, backup: row.backup, reviewed: row.reviewed ?? '',
    updatedAt: row.updated_at, version: row.version, assignedTo: row.assigned_to, assetTag: row.asset_tag,
    provenance: mapProvenance(row.provenance), demo: false }
}

function mapTask(row: Task & { archived_devices?: { name: string } | null }): WorkTicket {
  return { id: row.id, assetId: row.asset_id, category: row.category, status: row.status, assignedTo: row.assigned_to,
    dueOn: row.due_on, note: '', version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
    title: row.title ?? (row.category ? categoryLabel(row.category) : 'IT work'),
    description: row.description ?? '', workCategory: row.work_category ?? 'security', priority: row.priority ?? 'normal',
    completedAt: row.completed_at ?? (row.status === 'done' ? row.updated_at : null),
    archivedDevice: row.archived_asset_id ? { id: row.archived_asset_id, name: row.archived_devices?.name ?? 'Archived device' } : null }
}

function mapFollowUp(row: Task): FollowUp {
  const task = mapTask(row)
  if (!isFindingWork(task)) throw new DataError('not_found', 'The related device or finding is unavailable.')
  return task
}

function assetFields(input: AssetInput) {
  const result = validateAsset(input)
  if (!result.asset) throw new DataError('validation', 'Check the device fields before saving.')
  const { assetTag, observedOn, ...fields } = result.asset
  return { ...fields, asset_tag: assetTag, ...(observedOn ? { observed_on: observedOn } : {}) }
}

function requireVersion(version?: number) {
  if (version == null) throw new DataError('conflict', 'Reopen the device to load its current version.')
  return version
}

export class WorkspaceDataSource implements DataSource {
  readonly mode = 'workspace' as const
  readonly reviewWindow: number
  private readonly org: string
  private readonly role: WorkspaceRole

  constructor(private readonly client: WorkspaceClient, organization: Organization, private readonly signal: AbortSignal) {
    this.org = organization.id
    this.role = organization.role
    this.reviewWindow = organization.review_window_days
  }

  async health() { return { storage: 'ok' as const } }

  async capacity() {
    return result(await this.client.rpc('workspace_capacity', { p_org: this.org }).abortSignal(this.signal))
  }

  async listAssets() {
    const [devices, custody] = await Promise.all([
      this.role === 'viewer' ? this.client.rpc('workspace_devices', { p_org: this.org }).abortSignal(this.signal) :
        this.client.from('assets').select('*').eq('org_id', this.org).order('name').abortSignal(this.signal),
      this.client.rpc('workspace_custody', { p_org: this.org }).abortSignal(this.signal),
    ])
    const summaries = new Map<string, CustodySummary>(result(custody).map((row) => [row.asset_id,
      { id: row.custody_id ?? null, status: row.status, holder: row.holder_name ?? null }]))
    return result<Parameters<typeof mapDevice>[0][]>(devices).map((row) => ({ ...mapDevice(row), custody: summaries.get(row.id) }))
  }

  async listArchivedDevices() {
    const devices: ArchivedDevice[] = []
    for (let offset = 0; ; offset += 1000) {
      const page = result(await this.client.from('archived_devices').select('id,name,type,archived_at')
        .eq('org_id', this.org).order('archived_at', { ascending: false }).order('id').range(offset, offset + 999).abortSignal(this.signal))
      devices.push(...page.map((row) => ({ id: row.id, name: row.name, type: row.type, archivedAt: row.archived_at })))
      if (page.length < 1000) return devices
    }
  }

  async findingEvents(assetId: string, before?: Pick<FindingEvent, 'id' | 'at'>) {
    if (this.role === 'viewer') return { entries: [] }
    const pageSize = 20
    let query = this.client.from('finding_events').select('id,at,actor_id,actor_label,transition,category,evidence,provenance')
      .eq('org_id', this.org).eq('asset_id', assetId).order('at', { ascending: false }).order('id', { ascending: false }).limit(pageSize + 1)
    if (before) query = query.or(`at.lt.${before.at},and(at.eq.${before.at},id.lt.${before.id})`)
    const rows = result(await query.abortSignal(this.signal))
    const entries: FindingEvent[] = rows.slice(0, pageSize).map((row) => ({
      id: row.id, at: row.at, actorId: row.actor_id, actorLabel: row.actor_label, category: row.category,
      transition: row.transition as FindingEvent['transition'], recordedEvidence: mapEvidence(row.evidence),
      provenance: mapProvenance(row.provenance),
    }))
    return { entries, next: rows.length > pageSize ? entries.at(-1) : undefined }
  }

  async custodyHistory(assetId: string, before?: number) {
    const pageSize = 10
    let query = this.client.from('device_custody').select('id,holder_name,holder_kind,handed_off_on,handoff_note,return_requested_at,returned_on')
      .eq('org_id', this.org).eq('asset_id', assetId).order('id', { ascending: false }).limit(pageSize + 1)
    if (before !== undefined) query = query.lt('id', before)
    const rows = result(await query.abortSignal(this.signal))
    const entries: CustodyEntry[] = rows.slice(0, pageSize).map((row) => ({
      id: row.id, holder: row.holder_name, kind: row.holder_kind, handedOffOn: row.handed_off_on,
      note: row.handoff_note, requestedAt: row.return_requested_at, returnedOn: row.returned_on,
    }))
    return { entries, next: rows.length > pageSize ? entries.at(-1)?.id : undefined }
  }

  async changeCustody(assetId: string, expected: CustodySummary | undefined, change: CustodyChange) {
    const response = await this.client.rpc('change_device_custody', {
      p_org: this.org, p_asset: assetId, p_action: change.action,
      p_expected_id: expected?.id ?? undefined, p_expected_status: expected?.status,
      p_on: 'on' in change ? change.on : undefined,
      ...(change.action === 'issued' ? { p_holder_name: change.holder, p_holder_kind: change.kind, p_note: change.note } : {}),
    }).abortSignal(this.signal)
    if (response.error?.code === '40001') {
      throw new DataError('conflict', 'Custody changed while this form was open. Close it and review the latest record.')
    }
    if (response.error?.code === 'P4202') {
      throw new DataError('validation', change.action === 'issued'
        ? 'Use a handoff date on or after the previous return and no later than today.'
        : 'Use a return date on or after the handoff and no later than today.')
    }
    if (response.error?.code === '23505' || response.error?.code === '23514' || response.error?.code === '22023') {
      throw new DataError('validation', 'Check the custody status, dates, and recipient details before trying again.')
    }
    result(response)
  }

  async listFindingHistory() {
    const items: FindingHistory[] = []
    let cursor: FindingHistory | undefined
    for (;;) {
      const page = result(await this.client.rpc('finding_history_page', {
        p_org: this.org, p_after_asset: cursor?.assetId, p_after_category: cursor?.category,
      }).abortSignal(this.signal))
      items.push(...page.map((row) => {
        return { assetId: row.asset_id, category: row.category, firstRecordedAt: row.first_recorded_at,
          changedAt: row.changed_at, resolvedAt: row.resolved_at, reopened: row.reopened, evidence: JSON.stringify(row.evidence),
          recordedEvidence: mapEvidence(row.evidence), provenance: mapProvenance(row.provenance),
          archive: row.archived_at ? { name: row.archived_name, at: row.archived_at } : undefined }
      }))
      if (page.length < 250) return items
      cursor = items.at(-1)
    }
  }

  async auditPage(cursor: Pick<Tables['audit_log']['Row'], 'id' | 'at'> | null) {
    const rows = result(await this.client.rpc('audit_page', {
      p_org: this.org, p_before_at: cursor?.at, p_before_id: cursor?.id,
    }).abortSignal(this.signal))
    return rows.length > 25 ? { rows: rows.slice(0, 25), next: rows[24] } : { rows, next: null }
  }

  async deviceAudit(assetId: string, before?: Pick<DeviceRecordEvent, 'id' | 'at'>) {
    if (this.role !== 'admin') return { entries: [] }
    const pageSize = 25
    const rows = result(await this.client.rpc('device_audit_page', {
      p_org: this.org, p_asset: assetId, p_before_at: before?.at, p_before_id: before?.id,
    }).abortSignal(this.signal))
    const entries: DeviceRecordEvent[] = rows.slice(0, pageSize)
      .map(({ id, at, actor_label, action }) => ({ id, at, actor: actor_label, action }))
    return { entries, next: rows.length > pageSize ? entries.at(-1) : undefined }
  }

  async listFollowUps() {
    return (await this.listWork()).filter(isFindingWork)
  }

  async listWork() {
    if (this.role === 'viewer') return []
    const items: WorkTicket[] = []
    for (let offset = 0; ; offset += 1000) {
      const page = result(await this.client.from('follow_ups').select('*,archived_devices(name)').eq('org_id', this.org)
        .order('id').range(offset, offset + 999).abortSignal(this.signal))
      items.push(...page.map(mapTask))
      if (page.length < 1000) return items
    }
  }

  async listMembers() {
    if (this.role === 'viewer') return []
    const members = result(await this.client.from('memberships').select('user_id,role,profiles(display_name)')
      .eq('org_id', this.org).abortSignal(this.signal))
    return members.map(({ user_id, role, profiles }) => ({ id: user_id, role, displayName: profiles?.display_name ?? 'Member' }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
  }

  async createAsset(input: AssetInput, assignedTo?: string | null) {
    const [created] = result(await this.client.rpc('create_assets', {
      p_org: this.org, p_records: [{ ...assetFields(input), assigned_to: assignedTo ?? null }],
    }).abortSignal(this.signal))
    return mapDevice(created)
  }

  async importAssets(inputs: AssetInput[]) {
    const rows = result(await this.client.rpc('import_assets', {
      p_org: this.org, p_records: inputs.map(assetFields),
    }).abortSignal(this.signal))
    return rows.length
  }

  async updateAsset(id: string, input: AssetInput, version?: number, assignedTo?: string | null) {
    const fields = assetFields(input)
    const { endpoint, patch, backup, reviewed, notes, observed_on } = fields
    const p_patch = this.role === 'worker' ? { endpoint, patch, backup, reviewed, notes, observed_on } : { ...fields, assigned_to: assignedTo }
    return mapDevice(result(await this.client.rpc('update_asset', {
      p_org: this.org, p_id: id, p_expected_version: requireVersion(version), p_patch,
    }).abortSignal(this.signal)))
  }

  async deleteAsset(id: string, version?: number) {
    result(await this.client.rpc('delete_asset', {
      p_org: this.org, p_id: id, p_expected_version: requireVersion(version),
    }).abortSignal(this.signal))
  }

  async createFollowUp(input: NewFollowUp) {
    return mapFollowUp(result(await this.client.rpc('create_follow_up', {
      p_org: this.org, p_asset: input.assetId, p_category: input.category,
      p_fields: { assigned_to: input.assignedTo, due_on: input.dueOn, note: input.note },
    }).retry(false).abortSignal(this.signal)))
  }

  async updateFollowUp(id: string, expectedVersion: number, fields: Partial<FollowUpFields>) {
    const p_patch: Json = { status: fields.status, note: fields.note }
    if (this.role === 'admin') {
      p_patch.assigned_to = fields.assignedTo
      p_patch.due_on = fields.dueOn
    }
    return mapFollowUp(await this.saveTicket(id, expectedVersion, p_patch))
  }

  async deleteFollowUp(id: string, version: number) {
    result(await this.client.rpc('delete_follow_up', {
      p_org: this.org, p_id: id, p_expected_version: version,
    }).retry(false).abortSignal(this.signal))
  }

  async createWorkTicket(fields: TicketFields, finding: WorkTicket['category']) {
    const p_fields: Json = {
      title: fields.title, description: fields.description, work_category: fields.workCategory, priority: fields.priority, note: fields.note,
    }
    if (this.role === 'admin') {
      p_fields.assigned_to = fields.assignedTo
      p_fields.due_on = fields.dueOn
    }
    const ticket = result(await this.client.rpc('create_work_ticket', {
      p_org: this.org, p_asset: fields.assetId ?? undefined, p_finding: finding ?? undefined, p_fields,
    }).retry(false).abortSignal(this.signal))
    return ticket.id
  }

  async updateWorkTicket(ticket: WorkTicket, fields: TicketFields) {
    const p_patch: Json = { status: fields.status, note: fields.note }
    if (this.role === 'admin') {
      Object.assign(p_patch, {
        title: fields.title, description: fields.description, priority: fields.priority,
        assigned_to: fields.assignedTo, due_on: fields.dueOn,
      })
      if (!ticket.category) {
        p_patch.work_category = fields.workCategory
        if (!ticket.archivedDevice) p_patch.asset_id = fields.assetId
      }
    }
    await this.saveTicket(ticket.id, ticket.version, p_patch)
  }

  async updateWorkStatus(ticket: WorkTicket, status: WorkTicket['status']) {
    return mapTask(await this.saveTicket(ticket.id, ticket.version, { status }))
  }

  private async saveTicket(id: string, version: number, patch: Json) {
    return result(await this.client.rpc('update_follow_up', {
      p_org: this.org, p_id: id, p_expected_version: version, p_patch: patch,
    }).retry(false).abortSignal(this.signal))
  }

  async workActivity(id: string, before?: Pick<WorkActivity, 'id' | 'at'>) {
    const rows = result(await this.client.rpc('work_activity', {
      p_org: this.org, p_id: id, p_before_at: before?.at ?? undefined, p_before_id: before?.id,
    }).abortSignal(this.signal))
    const entries: WorkActivity[] = rows.slice(0, 20).map((row) => ({
      id: row.id, at: row.at, actor: row.actor_label, action: row.action, note: row.note,
      changes: jsonObject(row.changes),
    }))
    return { entries, next: rows.length > 20 ? entries.at(-1) : undefined }
  }
}
