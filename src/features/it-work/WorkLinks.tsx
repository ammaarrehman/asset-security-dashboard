import { ChevronRight, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useAppState } from '../../app/AppState'
import { isOutstanding, isReturnRequested } from '../../domain/deviceCustody'
import { inWorkView } from '../../domain/itWork'
import type { WorkCategory, WorkView } from '../../domain/itWork'
import { FollowUpState } from '../followups/FollowUpSummary'

export function NewWorkLink({ device, type = 'maintenance', label = 'New ticket', compact = false }: {
  device: string; type?: WorkCategory; label?: string; compact?: boolean
}) {
  return <Link className={compact ? 'button secondary compact' : 'button secondary'}
    to={`/work?${new URLSearchParams({ device, new: type })}`}>
    <Plus size={15} aria-hidden="true" /> {label}
  </Link>
}

export function ReturnWorkLink({ device }: { device: string }) {
  const { workTickets = [] } = useAppState()
  const active = workTickets.find(({ assetId, workCategory, status }) => assetId === device && workCategory === 'return' && status !== 'done')
  return active ? <Link className="button secondary compact" to={`/work?ticket=${active.id}`}>Open return ticket</Link>
    : <NewWorkLink device={device} type="return" label="Track return in IT Work" compact />
}

export function DeviceWork({ device, fullRecord }: { device: string; fullRecord: boolean }) {
  const { workTickets = [] } = useAppState()
  const linked = workTickets.filter((ticket) => ticket.assetId === device && (fullRecord || !ticket.category))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.updatedAt.localeCompare(a.updatedAt))
  const Heading = fullRecord ? 'h2' : 'h3'
  return <section className="detail-section"><Heading>IT work</Heading>
    {linked.length > 0 ? <>
      <ul className="category-list" role="list" aria-label="Related work tickets">
        {linked.slice(0, 5).map((ticket) => <li key={ticket.id}><Link className="category-row overview-link" to={`/work?ticket=${ticket.id}`}>
          <span>{ticket.title}</span><FollowUpState task={ticket} /><ChevronRight size={14} aria-hidden="true" />
        </Link></li>)}
      </ul>
      <Link className="text-link" to={`/work?device=${device}&view=all`}>All work for this device</Link>
    </> : <p className="muted">{fullRecord ? 'No work tickets linked to this device.' : 'No general work tickets linked to this device.'}</p>}
  </section>
}

export function WorkOverview({ user }: { user: string }) {
  const { workTickets = [], assets, today } = useAppState()
  const views: WorkView[] = ['mine', 'overdue', 'active']
  return <section className="side-block" aria-labelledby="work-overview-title">
    <div className="section-head"><h2 id="work-overview-title">IT work</h2><Link className="text-link" to="/it-work">Open queue</Link></div>
    <ul className="category-list">
      {views.map((view) => <li key={view}>
        <Link className="category-row overview-link" to={`/work?view=${view}`}>
          <span>{view === 'active' ? 'Active IT work' : view === 'overdue' ? 'Overdue IT work' : 'Assigned to me'}</span>
          <span className="category-count">{workTickets.filter((ticket) => inWorkView(ticket, view, user, today)).length}</span>
          <ChevronRight size={15} aria-hidden="true" />
        </Link>
      </li>)}
      <li><Link className="category-row overview-link" to="/inventory?custody=return_requested">
        <span>Due back</span><span className="category-count">{assets.filter(({ custody }) => isReturnRequested(custody)).length}</span>
        <ChevronRight size={15} aria-hidden="true" />
      </Link></li>
      <li><Link className="category-row overview-link" to="/inventory?custody=outstanding">
        <span>Out with people</span><span className="category-count">{assets.filter(({ custody }) => isOutstanding(custody)).length}</span>
        <ChevronRight size={15} aria-hidden="true" />
      </Link></li>
    </ul>
  </section>
}
