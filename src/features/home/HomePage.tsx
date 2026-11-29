import { ArrowRight, ChevronDown, ChevronRight, ShieldCheck, Plus, Upload } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router'
import { isReturnRequested } from '../../domain/deviceCustody'
import { buildCoverage, homeLifecycle } from '../../domain/coverage'
import type { FindingHistory } from '../../domain/findingHistory'
import { isOverdue, relatedFollowUp } from '../../domain/followUps'
import type { FollowUp, Member, WorkspaceRole } from '../../domain/followUps'
import { followUpRules, nextSteps, rankFollowUps } from '../../domain/insights'
import type { AssetView } from '../../domain/insights'
import { categories, reviewLabels, reviewState } from '../../domain/security'
import type { Category, ReviewFilter, SecurityStatus } from '../../domain/security'
import { ControlStrip, FindingTag } from '../../ui/Badges'
import { EmptyState } from '../../ui/EmptyState'
import { FollowUpState } from '../followups/FollowUpSummary'
import { useRecommendationMotion } from './useRecommendationMotion'
import { CoveragePanel } from './CoveragePanel'
import './home.css'

const pageSize = 11
type HomeProps = {
  rows: AssetView[]; tasks: FollowUp[]; members: readonly Member[]; history: FindingHistory[]; today: string
  role?: WorkspaceRole; user?: string; work?: ReactNode; reviewWindow?: number
  onAdd?: () => void; onImport?: () => void
  onInventory: (status?: SecurityStatus, mine?: boolean) => void
  onReview: (filter: ReviewFilter) => void
  onTasks?: (filter?: 'active' | 'overdue') => void
  onSelect: (id: string, trigger?: HTMLElement, finding?: Category) => void
}

export function HomePage({ rows, tasks, members, history, today, role, user, work, reviewWindow, onAdd, onImport, onInventory, onReview, onTasks, onSelect }: HomeProps) {
  const viewer = role === 'viewer'
  const operations = role === 'admin' || role === 'worker'
  const by = viewer ? 'type' : 'team'
  const [scope, setScope] = useState<'all' | 'mine'>(role === 'worker' ? 'mine' : 'all')
  const [selected, setSelected] = useState<string | null>()
  const [hovered, setHovered] = useState<string>()
  const [limit, setLimit] = useState(pageSize)
  const detailsId = useId()
  const ranked = useMemo(() => rankFollowUps(rows), [rows])
  const scoped = useMemo(() => operations && scope === 'mine'
    ? rows.filter(({ asset }) => asset.assignedTo === user) : rows, [operations, scope, rows, user])
  const priorities = useMemo(() => {
    if (scoped === rows) return ranked
    const ids = new Set(scoped.map(({ asset }) => asset.id))
    return ranked.filter(({ asset }) => ids.has(asset.id))
  }, [scoped, rows, ranked])
  const model = useMemo(() => buildCoverage(scoped, by), [scoped, by])
  const lifecycle = useMemo(() => homeLifecycle(rows, history, today), [rows, history, today])
  const reviews = useMemo(() => {
    const counts = { overdue: 0, due: 0, missing: 0, current: 0 }
    for (const { asset } of rows) counts[reviewState(asset.reviewed, today, reviewWindow)]++
    return counts
  }, [rows, today, reviewWindow])
  const shown = priorities.slice(0, limit)
  const active = selected === null ? undefined : shown.some(({ asset }) => asset.id === selected) ? selected : shown[0]?.asset.id
  const motion = useRecommendationMotion(priorities.length, scope, JSON.stringify([active, ...shown.map(({ asset }) => asset.id)]))
  const returns = operations ? rows.filter(({ asset }) => isReturnRequested(asset.custody)) : []
  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(categories.map(({ key }) => [key, { gaps: 0, unknown: 0 }])) as Record<Category, { gaps: number; unknown: number }>
    for (const { findings } of rows) {
      for (const { category, kind } of findings) counts[category][kind === 'gap' ? 'gaps' : 'unknown']++
    }
    return counts
  }, [rows])

  if (!rows.length) return <>
    <EmptyState title="No devices yet" action={onAdd && <div className="page-actions">
      {role === 'admin' && onImport && <button className="button primary" type="button" onClick={onImport}><Upload size={16} aria-hidden="true" /> Import CSV</button>}
      <button className={role === 'admin' ? 'button secondary' : 'button primary'} type="button" onClick={onAdd}><Plus size={16} aria-hidden="true" /> Add a device</button>
      {!role && onImport && <button className="button secondary" type="button" onClick={onImport}><Upload size={16} aria-hidden="true" /> Import CSV</button>}
    </div>}>{role === 'admin' ? 'Add a device or import a list to get started. No devices are discovered automatically.' :
      onAdd ? 'Add your first device or import your existing list. Leave details you don’t know as Unknown.' :
        'Your Admin hasn’t added devices yet. Recorded coverage and findings will appear here when devices are added.'}</EmptyState>
    {role === 'admin' && <section className="home-setup" aria-labelledby="first-setup">
      <h2 id="first-setup">Set up this workspace</h2>
      <ol>
        <li>Add devices or import your device list</li>
        <li>{members.length > 1 ? 'Invite a teammate · Teammates already joined' : <Link className="text-link" to="/settings/members">Invite a teammate</Link>}</li>
        <li>Assign record keepers after adding devices</li>
        <li>Record your first review when you’ve checked a device</li>
      </ol>
    </section>}
    {work && <div className="home-empty-work">{work}</div>}
  </>

  return <div className="home-layout">
    {model.count > 0
      ? <CoveragePanel model={model} by={by} highlighted={hovered ?? active} onInventory={(status) => onInventory(status, scope === 'mine')} />
      : <section className="home-coverage home-empty-scope" aria-labelledby="coverage-title">
        <h2 id="coverage-title">Recorded coverage</h2><p className="muted">No devices list you as their record keeper.</p>
      </section>}

    <section className="home-actions" aria-labelledby="actions-title">
      <div className="section-head home-section-head">
        <h2 id="actions-title">{viewer ? 'Devices to review' : 'Next actions'}</h2>
        {operations && <div role="group" aria-label="Action scope" className="segmented home-scope">
          {(['mine', 'all'] as const).map((item) => <button key={item} type="button" className="chip" aria-pressed={scope === item}
            onClick={() => { setScope(item); setHovered(undefined); setSelected(undefined); setLimit(pageSize) }}>
            {item === 'mine' ? 'Mine' : 'Everyone'}
          </button>)}
        </div>}
      </div>
      <p ref={motion.counter} className="home-subtitle" role="status">{priorities.length} of {scoped.length} {scoped.length === 1 ? 'device has' : 'devices have'} active findings
        {scope === 'mine' && <span> · Records you keep</span>}</p>
      {priorities.length ? <>
        <ol ref={motion.list} className="home-priorities" role="list" aria-label="Devices in priority order" onPointerLeave={() => setHovered(undefined)}>
          {shown.map(({ asset, findings, lead }, index) => {
            const expanded = active === asset.id
            const task = viewer ? undefined : relatedFollowUp(tasks, asset.id, lead.category)
            const keeper = operations && members.find(({ id }) => id === asset.assignedTo)?.displayName
            const assignee = task && members.find(({ id }) => id === task.assignedTo)?.displayName
            const step = lead.category === 'review' && asset.reviewed > today ? 'Verify and correct the review date' : nextSteps[lead.category]
            const label = viewer ? 'View finding' : task ? 'Review follow-up' : 'Review finding'
            const id = detailsId + '-' + asset.id
            return <li key={asset.id} data-recommendation={asset.id} className="home-priority" data-active={expanded ? '' : undefined}
              onPointerEnter={(event) => {
                // Commit the chart preview in the input frame, including in WebKit.
                if (event.pointerType === 'mouse') flushSync(() => setHovered(asset.id))
              }}>
              <button type="button" className="home-priority-toggle" aria-label={asset.name} aria-describedby={id + '-step'}
                aria-expanded={expanded} aria-controls={id} onClick={() => setSelected(expanded ? null : asset.id)}
                onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) setHovered(asset.id) }}
                onBlur={() => setHovered(undefined)}>
                <span className="home-rank" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className="home-device">
                  <span className="home-device-name">{asset.name}</span>
                  <span className="home-device-context">{viewer ? asset.type : asset.owner || asset.type}</span>
                </span>
                <span className="home-condition">
                  <ControlStrip asset={asset} />
                  <span className="home-step" id={id + '-step'}>{step}</span>
                </span>
                <ChevronDown className="home-expand" size={15} aria-hidden="true" />
              </button>
              <div id={id} className="home-recommendation" hidden={!expanded}>
                {expanded && <>
                  <p>{lead.action}</p>
                  <div className="home-recommendation-footer">
                    <button type="button" className="text-link home-action-link" onClick={(event) => onSelect(asset.id, event.currentTarget, lead.category)}>
                      {label}<span className="sr-only"> for {asset.name}</span><ArrowRight size={15} aria-hidden="true" />
                    </button>
                    {(operations || task) && <div className="home-assignment">
                      {operations && <span>Record keeper · {keeper || 'Unassigned'}</span>}
                      {task && <span className="home-task-state">Assignee · {assignee ?? 'Unassigned'} <FollowUpState task={task} /></span>}
                    </div>}
                  </div>
                  <ul className="home-tags" aria-label="Findings for this device" role="list">
                    {[lead, ...findings.filter((finding) => finding !== lead)].map((item) => <li key={item.category}><FindingTag finding={item} /></li>)}
                  </ul>
                </>}
              </div>
            </li>
          })}
        </ol>
        <div className="home-list-links">
          {priorities.length > pageSize && <button type="button" className="button secondary compact"
            onClick={() => setLimit((value) => value >= priorities.length ? pageSize : value + pageSize)}>{limit >= priorities.length ? 'Show fewer devices' : `Show more devices (${priorities.length - shown.length} remaining)`}</button>}
          <Link className="text-link home-action-link" to="/findings">All findings <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
        <details className="disclosure home-order">
          <summary>How this order is decided</summary>
          <ol>{followUpRules.map((rule) => <li key={rule}>{rule}</li>)}</ol>
          <p>This order comes from recorded findings. It’s a fixed sort, not a risk score.</p>
        </details>
      </> : <p className="home-clear"><ShieldCheck size={18} aria-hidden="true" />
        {scoped.length ? 'No active findings from the recorded information.' : 'Choose Everyone to see organization-wide findings.'}</p>}
    </section>

    <aside className="home-context" aria-label="Organization-wide findings, reviews and work">
      {returns.length > 0 && <section className="side-block" aria-labelledby="home-returns-title">
        <div className="section-head home-section-head"><h2 id="home-returns-title">Returns requested</h2>
          <Link className="text-link" to="/devices?custody=return_requested" aria-label={`${returns.length} return requests in Devices`}>{returns.length}</Link>
        </div>
        <ul className="category-list" role="list">{returns.slice(0, 3).map(({ asset }) => <li key={asset.id}>
          <button type="button" className="category-row overview-link home-return-row" onClick={(event) => onSelect(asset.id, event.currentTarget)}>
            <span>{asset.name}{asset.custody?.holder && <small>Held by {asset.custody.holder}</small>}</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </li>)}</ul>
      </section>}
      <section className="side-block" aria-labelledby="home-lifecycle-title">
        <div className="section-head home-section-head">
          <h2 id="home-lifecycle-title">Findings lifecycle</h2>
          {role === 'admin' && <Link className="text-link" to="/activity">Activity</Link>}
        </div>
        <dl className="home-lifecycle">
          <div><dt>New in the last 7 days</dt><dd><Link className="text-link" to="/findings?state=new"
            aria-label={`New findings · ${lifecycle.new}`}>{lifecycle.new}</Link></dd></div>
          <div><dt>Currently reopened</dt><dd><Link className="text-link" to="/findings?state=reopened"
            aria-label={`Reopened findings · ${lifecycle.reopened}`}>{lifecycle.reopened}</Link></dd></div>
          <div><dt>Resolved in the last 7 days</dt><dd><Link className="text-link" to="/findings?state=resolved&recent=7"
            aria-label={`Recently resolved findings · ${lifecycle.resolved}`}>{lifecycle.resolved}</Link></dd></div>
          <div><dt>Open first recorded over 30 days ago</dt><dd>{lifecycle.older}</dd></div>
        </dl>
      </section>
      {work}
      <section className="side-block" aria-labelledby="home-reviews-title">
        <div className="section-head home-section-head"><h2 id="home-reviews-title">Device reviews</h2></div>
        <ul className="category-list">
          {(['overdue', 'due', 'missing'] as const).map((key) => <li key={key}>
            <button className="category-row overview-link" type="button" onClick={() => onReview(key)}>
              <span>{reviewLabels[key]}</span><span className="category-count">{reviews[key]}</span><ChevronRight size={15} aria-hidden="true" />
            </button>
          </li>)}
        </ul>
      </section>
      <details className="home-category-links">
        <summary>Findings by category</summary>
        <ul className="category-list" role="list">{categories.filter(({ key }) => categoryCounts[key].gaps || categoryCounts[key].unknown)
          .map(({ key, label }) => {
            const { gaps, unknown } = categoryCounts[key]
            return <li key={key}><Link className="category-row overview-link" to={`/findings?category=${key}`}>
              <span>{label}</span><span className="sr-only">{gaps} recorded gaps, {unknown} to verify</span>
              <span className="category-count" aria-hidden="true">{gaps + unknown}</span><ChevronRight size={15} aria-hidden="true" />
            </Link></li>
          })}</ul>
        {!ranked.length && <p className="muted">No active findings.</p>}
      </details>
      {onTasks && <section className="side-block" aria-labelledby="home-tasks-title">
        <div className="section-head home-section-head">
          <h2 id="home-tasks-title">Follow-up progress</h2><button type="button" className="text-link" onClick={() => onTasks()}>All follow-ups</button>
        </div>
        <ul className="category-list">
          <li><button type="button" className="category-row overview-link" onClick={() => onTasks('overdue')}>
            <span>Overdue follow-ups</span><span className="category-count">{tasks.filter((task) => isOverdue(task, today)).length}</span><ChevronRight size={15} aria-hidden="true" />
          </button></li>
          <li><button type="button" className="category-row overview-link" onClick={() => onTasks('active')}>
            <span>Active follow-ups</span><span className="category-count">{tasks.filter(({ status }) => status !== 'done').length}</span><ChevronRight size={15} aria-hidden="true" />
          </button></li>
        </ul>
      </section>}
    </aside>
  </div>
}
