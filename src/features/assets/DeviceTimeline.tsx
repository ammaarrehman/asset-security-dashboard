import { useInfiniteQuery } from '@tanstack/react-query'
import { ClipboardList, Flag, History, PackageCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { inventoryKeys, useDataSource } from '../../app/providers'
import type { DeviceRecordEvent } from '../../data/DataSource'
import { formatDate } from '../../domain/assets'
import type { FindingEvent, FindingHistory } from '../../domain/findingHistory'
import { categoryLabel } from '../../domain/followUps'
import type { Member } from '../../domain/followUps'
import type { WorkActivity, WorkTicket } from '../../domain/itWork'
import { activityDetails, workTime } from '../it-work/WorkActivity'
import { EvidenceProvenance } from './EvidenceProvenance'
import type { RecordKey } from '../../domain/insights'

type Entry = {
  key: string
  eventId?: string | number
  at: string | null
  kind: 'Record' | 'Finding' | 'Custody' | 'Work'
  title: string
  actor?: string | null
  detail?: ReactNode
}
const icons = { Record: History, Finding: Flag, Custody: PackageCheck, Work: ClipboardList }
const transitions = { recorded: 'Finding first recorded', changed: 'Finding evidence changed', resolved: 'Finding resolved', reopened: 'Finding reopened' }
const auditActions: Record<string, string> = { insert: 'Device registered', update: 'Device record updated', archive: 'Device archived', delete: 'Device archived' }
type WorkCursor = { ticket: WorkTicket; before?: Pick<WorkActivity, 'id' | 'at'> }

function eventTime(at: string | null) {
  if (!at) return -Infinity
  // Date.parse keeps milliseconds. Preserve the remaining PostgreSQL timestamp precision.
  const fraction = at.match(/\.(\d{4,})/)?.[1]
  return Date.parse(at) * 1000 + Number(fraction?.slice(3, 6).padEnd(3, '0') ?? 0)
}

function compareEvents(a: Entry, b: Entry) {
  const order = eventTime(b.at) - eventTime(a.at) || a.kind.localeCompare(b.kind)
  if (order) return order
  const left = BigInt(a.eventId ?? 0)
  const right = BigInt(b.eventId ?? 0)
  if (left !== right) return left > right ? -1 : 1
  return a.key.localeCompare(b.key)
}

/** The record page mounts this component only while History is open. */
export function DeviceTimeline({ id, history, tickets, members, canReadActors, admin, custody, updatedAt, archivedAt }: {
  id: string; history: FindingHistory[]; tickets: WorkTicket[]; members: readonly Member[]
  canReadActors: boolean; admin: boolean; custody: boolean; updatedAt?: string; archivedAt?: string
}) {
  const source = useDataSource()
  const recordHistory = admin && !!source.deviceAudit
  const findings = useInfiniteQuery({
    queryKey: [...inventoryKeys.all, 'device-events', id],
    initialPageParam: undefined as Pick<FindingEvent, 'id' | 'at'> | undefined,
    enabled: canReadActors && !!source.findingEvents,
    queryFn: ({ pageParam }) => source.findingEvents!(id, pageParam),
    getNextPageParam: (last) => last.next,
  })
  const handoffs = useInfiniteQuery({
    queryKey: [...inventoryKeys.all, 'custody-history', id],
    initialPageParam: undefined as number | undefined,
    enabled: canReadActors && custody && !!source.custodyHistory,
    queryFn: ({ pageParam }) => source.custodyHistory!(id, pageParam),
    getNextPageParam: (last) => last.next,
  })
  const audit = useInfiniteQuery({
    queryKey: [...inventoryKeys.all, 'device-audit', id],
    initialPageParam: undefined as Pick<DeviceRecordEvent, 'id' | 'at'> | undefined,
    enabled: recordHistory,
    queryFn: ({ pageParam }) => source.deviceAudit!(id, pageParam),
    getNextPageParam: (last) => last.next,
  })
  const work = useInfiniteQuery({
    queryKey: [...inventoryKeys.all, 'device-work-activity', id, tickets.map(({ id }) => id)],
    initialPageParam: tickets.map((ticket): WorkCursor => ({ ticket })),
    enabled: canReadActors && !!source.workActivity && !!tickets.length,
    queryFn: async ({ pageParam }) => {
      const first = pageParam.slice(0, 4)
      const pages = await Promise.all(first.map(({ ticket, before }) => source.workActivity!(ticket.id, before)))
      const next = pageParam.slice(first.length)
      const entries = pages.flatMap((page, index) => {
        const { ticket } = first[index]
        if (page.next) next.push({ ticket, before: page.next })
        return page.entries.map((event) => ({ event, ticket }))
      })
      return { entries, next: next.length ? next : undefined }
    },
    getNextPageParam: (last) => last.next,
  })

  const entries: Entry[] = []
  const events = canReadActors ? findings.data?.pages.flatMap((page) => page.entries) ?? [] : []
  const categories = new Set(events.map(({ category }) => category))
  for (const event of events) {
    const values = event.recordedEvidence ?? {}
    entries.push({ key: 'event-' + event.id, eventId: event.id, at: event.at, kind: 'Finding',
      title: `${transitions[event.transition]} · ${categoryLabel(event.category)}`,
      actor: event.actorLabel ?? 'Unknown actor',
      detail: <EvidenceProvenance label="Historical evidence provenance" fields={Object.keys(values) as RecordKey[]}
        values={values} provenance={event.provenance} showActor={canReadActors} />,
    })
  }
  for (const item of history) {
    if (categories.has(item.category)) continue
    const values = item.recordedEvidence ?? {}
    const date = item.resolvedAt ?? item.changedAt
    const label = item.resolvedAt ? transitions.resolved : item.reopened ? transitions.reopened
      : item.firstRecordedAt === item.changedAt ? transitions.recorded : transitions.changed
    entries.push({ key: 'summary-' + item.category, at: date, kind: 'Finding',
      title: `${label} · ${categoryLabel(item.category)}`,
      detail: <EvidenceProvenance label="Historical evidence provenance" fields={Object.keys(values) as RecordKey[]}
        values={values} provenance={item.provenance} showActor={canReadActors} />,
    })
    if (item.firstRecordedAt !== date) entries.push({
      key: 'first-' + item.category, at: item.firstRecordedAt, kind: 'Finding',
      title: `${transitions.recorded} · ${categoryLabel(item.category)}`,
    })
  }
  if (canReadActors) {
    for (const handoff of handoffs.data?.pages.flatMap((page) => page.entries) ?? []) {
      entries.push({ key: 'issued-' + handoff.id, eventId: handoff.id, at: handoff.handedOffOn, kind: 'Custody',
        title: `Issued to ${handoff.holder} · ${handoff.kind}`, detail: handoff.note && <p className="notes">{handoff.note}</p> })
      if (handoff.requestedAt) entries.push({ key: 'requested-' + handoff.id, eventId: handoff.id, at: handoff.requestedAt, kind: 'Custody', title: `Return requested from ${handoff.holder}` })
      if (handoff.returnedOn) entries.push({ key: 'returned-' + handoff.id, eventId: handoff.id, at: handoff.returnedOn, kind: 'Custody', title: `Returned by ${handoff.holder}` })
    }
    for (const { event, ticket } of work.data?.pages.flatMap((page) => page.entries) ?? []) {
      entries.push({ key: 'work-' + ticket.id + '-' + event.id, eventId: event.id, at: event.at, actor: event.actor, kind: 'Work',
        title: event.note ? (event.action === 'legacy_note' ? 'Legacy progress note' : 'Progress note') : activityDetails(event, members).join(' · ') || 'Ticket updated',
        detail: <><p className="muted">{ticket.title}</p>{event.note && <p className="notes">{event.note}</p>}</> })
    }
  }
  const recordEvents = admin ? audit.data?.pages.flatMap((page) => page.entries) ?? [] : []
  for (const event of recordEvents) entries.push({ key: 'record-' + event.id, eventId: event.id, at: event.at, kind: 'Record',
    title: auditActions[event.action] ?? 'Device record changed', actor: event.actor ?? 'Unknown actor' })
  const canShowRecordSummary = !recordHistory || (audit.isSuccess && !audit.hasNextPage)
  if (canShowRecordSummary && archivedAt && !recordEvents.some(({ action }) => action === 'archive' || action === 'delete')) {
    entries.push({ key: 'archived', at: archivedAt, kind: 'Record', title: 'Device archived' })
  } else if (canShowRecordSummary && updatedAt && !recordEvents.length) {
    entries.push({ key: 'latest', at: updatedAt, kind: 'Record', title: 'Latest recorded device update' })
  }
  entries.sort(compareEvents)
  const queries = [findings, handoffs, work]
  const failing = queries.filter((item) => item.isError)
  const older = queries.filter((item) => item.hasNextPage)
  const loading = queries.some((item) => item.isLoading)
  const fetchingOlder = queries.some((item) => item.isFetchingNextPage)
  const summary = useRef<HTMLParagraphElement>(null)
  const requestedMore = useRef(false)
  const recordStatus = useRef<HTMLParagraphElement>(null)
  const requestedRecords = useRef(false)
  useEffect(() => {
    if (requestedMore.current && !fetchingOlder && !older.length) {
      requestedMore.current = false
      summary.current?.focus({ preventScroll: true })
    }
  }, [fetchingOlder, older.length])
  useEffect(() => {
    if (requestedRecords.current && !audit.isFetchingNextPage && !audit.hasNextPage && audit.isSuccess) {
      requestedRecords.current = false
      recordStatus.current?.focus({ preventScroll: true })
    }
  }, [audit.hasNextPage, audit.isFetchingNextPage, audit.isSuccess])
  const loadingRecords = recordHistory && audit.isLoading
  const status = fetchingOlder ? 'Loading more history…' : loading || loadingRecords ? 'Loading history…'
    : `Showing ${entries.length} ${entries.length === 1 ? 'event' : 'events'}${older.length || audit.hasNextPage ? ' so far. More history is available.' : '.'}`
  const auditStatus = audit.isFetchingNextPage ? 'Loading older device record changes…' : loadingRecords ? 'Loading device record changes…'
    : audit.isSuccess && (recordEvents.length
      ? `Showing ${recordEvents.length} device record changes${audit.hasNextPage ? ' so far.' : '.'}`
      : 'No device record changes were found.')
  return <section className="device-history detail-section" aria-labelledby="device-history-title">
    <h2 id="device-history-title">Device history</h2>
    <p className="muted">{canReadActors ? 'Recorded device changes, finding transitions, handoffs and linked work. Times are shown in UTC.' :
      'Recorded updates and finding lifecycle history. Times are shown in UTC.'}</p>
    <p ref={summary} role="status" tabIndex={-1} className="meta device-history-status">{status}</p>
    {!!failing.length && <div className="notice" role="alert"><p>Some history could not be loaded.</p>
      <button className="button secondary compact" type="button"
        onClick={() => { for (const item of failing) void (item.isFetchNextPageError ? item.fetchNextPage() : item.refetch()) }}>Try again</button>
    </div>}
    {recordHistory && <>
      <p ref={recordStatus} role="status" tabIndex={-1} className="meta">{auditStatus}</p>
      {audit.isError && <div className="notice" role="alert"><p>Device record changes could not be loaded.</p>
        <button className="button secondary compact" type="button" onClick={() => {
          void (audit.isFetchNextPageError ? audit.fetchNextPage() : audit.refetch())
        }}>Retry device record changes</button></div>}
    </>}
    {entries.length ? <ol className="device-timeline" role="list" aria-label="Recorded device events">
      {entries.map(({ key, kind, at, title, actor, detail }) => {
        const Icon = icons[kind]
        return <li key={key}>
          <Icon size={16} aria-hidden="true" />
          <div><p className="device-event-kind">{kind}</p><p><strong>{title}</strong></p>{detail}</div>
          <p className="device-event-date">{at ? <time dateTime={at}>{at.length === 10 ? formatDate(at) : workTime(at)}</time> : 'Date unknown'}
            {actor && <span>{actor}</span>}</p>
        </li>
      })}
    </ol> : !loading && !loadingRecords && !failing.length && !audit.isError &&
      <p className="muted">No history is available for this device.</p>}
    {(audit.hasNextPage || !!older.length) && <div className="page-actions">
      {audit.hasNextPage && <button type="button" className="button secondary compact" aria-disabled={audit.isFetching || audit.isError}
        onClick={() => {
          if (audit.isFetching || audit.isError) return
          requestedRecords.current = true
          void audit.fetchNextPage()
        }}>Load more device record changes</button>}
      {!!older.length && <button type="button" className="button secondary compact" aria-disabled={fetchingOlder || !!failing.length}
        onClick={() => {
          if (fetchingOlder || failing.length) return
          requestedMore.current = true
          for (const item of older) void item.fetchNextPage()
        }}>{fetchingOlder ? 'Loading more history…' : 'Load more history'}</button>}
    </div>}
  </section>
}
