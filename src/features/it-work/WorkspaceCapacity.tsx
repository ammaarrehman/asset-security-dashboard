import { useQuery } from '@tanstack/react-query'
import { inventoryKeys } from '../../app/providers'
import type { WorkspaceDataSource } from '../../data/supabase/WorkspaceDataSource'

const labels: Record<string, string> = {
  active_tickets: 'Active tickets',
  daily_changes: 'Daily change units',
  daily_registrations: 'Daily device registrations',
  retained_tickets: 'Retained tickets',
  notes: 'Progress notes',
  work_history: 'Work audit rows and reservations',
  other_history: 'Other audit rows',
  finding_history: 'Finding events',
}

export function WorkspaceCapacity({ source }: { source: WorkspaceDataSource }) {
  const { data, isError } = useQuery({ queryKey: inventoryKeys.capacity, queryFn: () => source.capacity() })
  const configuration = data?.find(({ metric }) => metric === 'configuration')
  const usage = data?.filter(({ metric }) => Object.hasOwn(labels, metric)) ?? []
  const nearLimit = usage.some(({ used, maximum }) => maximum != null && used >= maximum * 0.8)
  const warning = configuration && (configuration.maximum == null || configuration.used === 1)
    ? 'Contact the workspace operator to reopen discretionary changes.'
    : nearLimit ? 'A workspace limit or evidence warning threshold is at least 80% used.' : ''

  return <div className="workspace-capacity">
    {warning && <p role="status">{warning}</p>}
    <details>
      <summary>Workspace capacity</summary>
      {isError && <p>Capacity could not be loaded.</p>}
      {!data && !isError && <p>Loading capacity…</p>}
      {data && <>
        <p className="meta">Daily allowances reset at midnight UTC.</p>
        <dl>{usage.map(({ metric, used, maximum, enforced }) => <div key={metric}>
          <dt>{labels[metric]}</dt>
          <dd>{used.toLocaleString()}{maximum != null && ` / ${maximum.toLocaleString()} ${enforced ? 'limit' : 'warning'}`}</dd>
        </div>)}</dl>
      </>}
    </details>
  </div>
}
