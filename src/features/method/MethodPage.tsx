import { lazy, Suspense, useEffect, useRef } from 'react'
import { followUpRules, rankFollowUps } from '../../domain/insights'
import type { AssetView } from '../../domain/insights'
import { reviewWindowDays } from '../../domain/security'
import type { Category } from '../../domain/security'
import { FindingKind, StatusBadge } from '../../ui/Badges'

const RelationshipMap = lazy(async () => ({ default: (await import('./RelationshipMap')).RelationshipMap }))

const methodRules = (window: number): { category: string; rule: string; kind: 'gap' | 'unknown'; step: string }[] => [
  { category: 'Endpoint protection', rule: 'Endpoint protection is recorded as Missing.', kind: 'gap', step: 'Enable or install approved protection and confirm it runs.' },
  { category: 'Patch management', rule: 'Patch status is recorded as Overdue.', kind: 'gap', step: 'Schedule security updates and confirm the device reports current.' },
  { category: 'Backup readiness', rule: 'Backup status is recorded as Disabled.', kind: 'gap', step: 'Enable an approved backup and test a restore.' },
  { category: 'Missing information', rule: 'Any of the three controls is recorded as Unknown.', kind: 'unknown', step: 'Verify with the device owner and update the record.' },
  { category: 'Review recency', rule: 'No review date is recorded, or it is in the future.', kind: 'unknown', step: 'Review the device and record the date.' },
  { category: 'Review recency', rule: `The last review was more than ${window} days ago.`, kind: 'gap', step: 'Recheck the controls and record a new review date.' },
]

/** The method behind every finding: the rules, their order, what each status means, and what the product does not do. */
export function MethodPage({ rows, reviewWindow = reviewWindowDays, onSelect, onFindings }: {
  rows: AssetView[]; reviewWindow?: number; onSelect: (id: string, trigger?: HTMLElement) => void; onFindings: (category: Category) => void
}) {
  const rules = methodRules(reviewWindow)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (document.activeElement === document.body) heading.current?.focus() }, [])
  return <div className="page page-reading">
    <div className="page-header">
      <div><h1 ref={heading} tabIndex={-1}>How findings work</h1>
        <p>Findings come from fixed rules applied to what people recorded. Nothing is scanned, scored, or verified by the app.</p></div>
    </div>
    <div className="method">
      <section aria-labelledby="rules-title">
        <div className="section-head"><h2 id="rules-title">The rules</h2></div>
        <table className="rules-table">
          <thead><tr><th scope="col">Category</th><th scope="col">A finding appears when</th><th scope="col">Kind</th><th scope="col">Recommended next step</th></tr></thead>
          <tbody>{rules.map((rule) => <tr key={rule.rule}><td>{rule.category}</td><td>{rule.rule}</td><td><FindingKind kind={rule.kind} /></td><td>{rule.step}</td></tr>)}</tbody>
        </table>
      </section>

      <section aria-labelledby="status-title">
        <div className="section-head"><h2 id="status-title">What each status means</h2></div>
        <div className="status-defs">
          <div className="status-def"><StatusBadge status="attention" /><p>At least one recorded gap. Follow it up first.</p></div>
          <div className="status-def"><StatusBadge status="unknown" /><p>No recorded gaps, but something is unknown or undated. Unknown is never treated as a pass.</p></div>
          <div className="status-def"><StatusBadge status="healthy" /><p>No gaps flagged in the record. The controls still need independent verification.</p></div>
        </div>
      </section>

      <section aria-labelledby="coverage-method-title" className="prose">
        <div className="section-head"><h2 id="coverage-method-title">Reading recorded coverage</h2></div>
        <p>Each slice represents a device. The bands show the recorded review date, endpoint protection, patches and backups, from outside in. A hatched portion marks unknown information.</p>
        <p>The tables on Home give device totals by team or type and counts for each recorded field. With more than 240 devices, the bands show proportions within groups.</p>
      </section>

      <section aria-labelledby="order-title" className="prose">
        <div className="section-head"><h2 id="order-title" style={{ color: 'var(--text-primary)' }}>How the follow-up order is decided</h2></div>
        <ol>{followUpRules.map((rule) => <li key={rule}>{rule}</li>)}</ol>
        <p>It is a fixed sort, not a risk score, and uses nothing beyond the records.</p>
      </section>

      <Suspense fallback={<p role="status">Loading the relationship diagram…</p>}>
        <RelationshipMap rows={rows} reviewWindow={reviewWindow} initial={rankFollowUps(rows)[0]?.lead.category} onSelect={onSelect} onFindings={onFindings} />
      </Suspense>

      <section aria-labelledby="limits-title" className="prose">
        <div className="section-head"><h2 id="limits-title" style={{ color: 'var(--text-primary)' }}>What it does not do</h2></div>
        <ul>
          <li>It does not discover, scan, or connect to devices or security tools.</li>
          <li>It does not verify that a control works. It evaluates what someone recorded.</li>
          <li>It does not score risk or prove compliance with any framework.</li>
        </ul>
      </section>
    </div>
  </div>
}
