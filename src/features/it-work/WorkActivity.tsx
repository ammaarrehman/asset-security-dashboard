import { useInfiniteQuery } from '@tanstack/react-query'
import { inventoryKeys } from '../../app/providers'
import type { WorkspaceDataSource } from '../../data/supabase/WorkspaceDataSource'
import { formatDate, validDate } from '../../domain/assets'
import { followUpLabels } from '../../domain/followUps'
import type { FollowUpStatus, Member } from '../../domain/followUps'
import type { WorkActivity as Activity } from '../../domain/itWork'
import { workCategories, workPriorities } from '../../domain/itWork'
import type { WorkCategory, WorkPriority } from '../../domain/itWork'

const changes: Record<string, string> = {
  title: 'Title edited', description: 'Description edited', note: 'Legacy progress note edited',
  asset_id: 'Device link updated', work_category: 'Category updated', priority: 'Priority updated',
  due_on: 'Due date updated', assigned_to: 'Assignment updated', archived_asset_id: 'Related device archived',
}

export function activityDetails(entry: Activity, members: readonly Member[]) {
  if (entry.action === 'insert') return ['Ticket created']
  if (entry.action === 'delete') return ['Follow-up removed from the queue']
  const descriptions: string[] = []
  for (const [field, change] of Object.entries(entry.changes)) {
    if (field === 'asset_id' && entry.changes.archived_asset_id) continue
    const { from, to } = change && typeof change === 'object' ? change as { from?: unknown; to?: unknown } : {}
    if (field === 'status') {
      const label = followUpLabels[to as FollowUpStatus]
      if (to === 'done') descriptions.push('Ticket completed')
      else if (from === 'done' && label) descriptions.push(`Ticket reopened as ${label}`)
      else if (label) descriptions.push(`Status changed to ${label}`)
    } else if (field === 'assigned_to') {
      descriptions.push(to ? `Assigned to ${members.find(({ id }) => id === to)?.displayName ?? 'a former member'}` : 'Unassigned')
    } else if (field === 'priority' && workPriorities[to as WorkPriority]) {
      descriptions.push(`Priority changed to ${workPriorities[to as WorkPriority].toLowerCase()}`)
    } else if (field === 'due_on') {
      descriptions.push(typeof to === 'string' && validDate(to) ? `Due date changed to ${formatDate(to)}` : 'Due date cleared')
    } else if (field === 'work_category' && workCategories[to as WorkCategory]) {
      descriptions.push(`Category changed to ${workCategories[to as WorkCategory]}`)
    } else if (changes[field]) descriptions.push(changes[field])
  }
  return descriptions
}

export function WorkActivity({ id, source, members, heading = true }: {
  id: string; source: WorkspaceDataSource; members: readonly Member[]; heading?: boolean
}) {
  const query = useInfiniteQuery({
    queryKey: [...inventoryKeys.all, 'work-activity', id], initialPageParam: undefined as Pick<Activity, 'id' | 'at'> | undefined,
    queryFn: ({ pageParam }) => source.workActivity(id, pageParam), getNextPageParam: (page) => page.next, gcTime: 0,
  })
  const entries = query.data?.pages.flatMap((page) => page.entries) ?? []
  return <section className="detail-section">{heading && <h3>Activity history</h3>}
    {query.isPending && <p className="meta" role="status">Loading activity…</p>}
    {query.isError && <><p className="field-error" role="alert">Activity could not be loaded.</p>
      <button type="button" className="button secondary compact" onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}>Try again</button></>}
    {query.isSuccess && !entries.length && <p className="muted">No activity recorded.</p>}
    {!!entries.length && <ol className="work-activity" role="list">{entries.map((entry) => {
      const legacy = entry.action === 'legacy_note'
      const label = entry.note ? (legacy ? 'Legacy progress note' : 'Progress note') : activityDetails(entry, members).join(' · ') || 'Ticket updated'
      return <li key={entry.id}>
        <p>{label}</p>
        {entry.note && <p className="notes">{entry.note}</p>}
        <p className="meta">{entry.actor ?? (entry.note ? 'Author unknown' : 'System')} · {entry.at
          ? <time dateTime={entry.at}>{workTime(entry.at)}</time> : 'Date unknown'}</p>
      </li>
    })}</ol>}
    {query.hasNextPage && !query.isError && <p className="meta work-history-caption" role="status">Showing {entries.length} entries. Older activity is available.</p>}
    {query.hasNextPage && !query.isError && <button type="button" className="button secondary compact" disabled={query.isFetchingNextPage}
      onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading older activity…' : 'Show older activity'}</button>}
  </section>
}

export const workTime = (at: string) => new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
}).format(new Date(at)) + ' UTC'
