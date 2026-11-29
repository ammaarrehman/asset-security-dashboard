import { ArrowRight, CornerDownRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { buildRelationshipMap } from '../../domain/insights'
import type { AssetView } from '../../domain/insights'
import type { Category } from '../../domain/security'
import { deviceIcons } from '../../ui/Badges'

type Edge = { id: string; from: string; to: string; live: boolean; active: boolean }
type Geometry = { width: number; height: number; paths: Record<string, { d: string; x1: number; y1: number; x2: number; y2: number }> }
const maxDevices = 6

/**
 * Devices → recorded fields → findings → next steps: the app's own rules applied to the current records.
 * It is a diagram of the data model, not a network map or a scan. Static: nothing animates.
 */
export function RelationshipMap({ rows, reviewWindow, initial, onSelect, onFindings }: {
  rows: AssetView[]; reviewWindow?: number; initial?: Category; onSelect: (id: string, trigger?: HTMLElement) => void; onFindings: (category: Category) => void
}) {
  const map = buildRelationshipMap(rows, reviewWindow)
  const [picked, setPicked] = useState<Category | null>(null)
  const active = picked ?? initial ?? null
  const selected = map.categories.find(({ key }) => key === active)

  const edges: Edge[] = [
    ...map.typeLinks.map((link) => ({ id: `t:${link.from}>${link.to}`, from: `type:${link.from}`, to: `record:${link.to}`,
      live: true, active: !!active && !!link.byCategory[active] })),
    ...map.recordLinks.map((link) => ({ id: `r:${link.from}>${link.to}`, from: `record:${link.from}`, to: `category:${link.to}`,
      live: link.count > 0, active: link.to === active && link.count > 0 })),
    ...map.categories.map((category) => ({ id: `a:${category.key}`, from: `category:${category.key}`, to: `action:${category.key}`,
      live: category.count > 0, active: category.key === active })),
  ]
  const activeNodes = new Set(edges.filter((edge) => edge.active).flatMap(({ from, to }) => [from, to]))
  if (active) activeNodes.add(`category:${active}`).add(`action:${active}`)
  const nodeClass = (id: string, extra = '') => `flow-node ${extra} ${!active ? '' : activeNodes.has(id) ? 'is-on' : 'is-off'}`.replace(/\s+/g, ' ').trim()

  const container = useRef<HTMLDivElement>(null)
  const edgeList = useRef(edges)
  edgeList.current = edges
  const [geometry, setGeometry] = useState<Geometry | null>(null)
  const signature = edges.map(({ id }) => id).join('|') + '#' + map.types.map(({ key }) => key).join('|')

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    function measure() {
      const svg = root!.querySelector('svg')
      if (!svg || getComputedStyle(svg).display === 'none') return
      const frame = root!.getBoundingClientRect()
      const boxes = new Map<string, DOMRect>()
      root!.querySelectorAll<HTMLElement>('[data-node]').forEach((node) => boxes.set(node.dataset.node!, node.getBoundingClientRect()))
      const ends = edgeList.current.filter(({ from, to }) => boxes.get(from)?.width && boxes.get(to)?.width)
      const centre = (id: string) => { const box = boxes.get(id)!; return box.top + box.height / 2 }
      // Spread the attachment points along each node edge so lines do not stack on one pixel.
      function port(node: string, side: 'from' | 'to', id: string) {
        const box = boxes.get(node)!
        const other = side === 'from' ? 'to' : 'from'
        const siblings = ends.filter((edge) => edge[side] === node).sort((a, b) => centre(a[other]) - centre(b[other]))
        const step = Math.min(7, (box.height - 14) / Math.max(siblings.length, 1))
        const offset = (siblings.findIndex((edge) => edge.id === id) - (siblings.length - 1) / 2) * step
        return { x: (side === 'from' ? box.right : box.left) - frame.left, y: box.top + box.height / 2 + offset - frame.top }
      }
      const paths: Geometry['paths'] = {}
      const r = (value: number) => Math.round(value * 10) / 10
      for (const { id, from, to } of ends) {
        const a = port(from, 'from', id)
        const b = port(to, 'to', id)
        const bend = (b.x - a.x) * 0.5
        paths[id] = { d: `M${r(a.x)} ${r(a.y)}C${r(a.x + bend)} ${r(a.y)} ${r(b.x - bend)} ${r(b.y)} ${r(b.x)} ${r(b.y)}`, x1: r(a.x), y1: r(a.y), x2: r(b.x), y2: r(b.y) }
      }
      const next = { width: Math.round(frame.width), height: Math.round(frame.height), paths }
      setGeometry((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    let cancelled = false
    document.fonts?.ready.then(() => { if (!cancelled) measure() })
    return () => { cancelled = true; observer.disconnect() }
  }, [signature])

  const flagged = rows.filter(({ findings }) => findings.length).length
  const findingsTotal = map.categories.reduce((sum, { count }) => sum + count, 0)

  return <section aria-labelledby="flow-title">
    <div className="section-head"><h2 id="flow-title">How records become findings</h2></div>
    <p className="muted" style={{ maxWidth: '40rem' }}>Each line is one of the rules above applied to a recorded value. Select a finding category to trace it.</p>
    <div className={active ? 'flow-map has-active' : 'flow-map'} ref={container}>
      <svg className="flow-links" aria-hidden="true" focusable="false" width={geometry?.width ?? 0} height={geometry?.height ?? 0}
        viewBox={`0 0 ${geometry?.width ?? 0} ${geometry?.height ?? 0}`}>
        {geometry && edges.filter(({ id }) => geometry.paths[id]).sort((a, b) => Number(a.active) - Number(b.active)).map((edge) => {
          const path = geometry.paths[edge.id]
          return <g key={edge.id} className={`flow-edge ${edge.active ? 'is-active' : edge.live ? 'is-live' : 'is-rule'}`}>
            <path className="flow-line" d={path.d} />
            <circle className="flow-port" cx={path.x1} cy={path.y1} r={2} />
            <circle className="flow-port" cx={path.x2} cy={path.y2} r={2} />
          </g>
        })}
      </svg>

      <div className="flow-stage">
        <h3 className="stage-label">Devices<span className="stage-count">{rows.length} recorded</span></h3>
        {map.types.length ? <ul className="stage-nodes">{map.types.map(({ key, count, flagged: withFindings }) => {
          const Icon = deviceIcons[key]
          return <li key={key} className={nodeClass(`type:${key}`)} data-node={`type:${key}`}>
            <Icon size={15} aria-hidden="true" /><span className="node-label">{key}</span>
            <span className="node-count">{count}</span><span className="sr-only">devices, {withFindings} with findings</span>
          </li>
        })}</ul> : <p className="muted">No devices recorded.</p>}
      </div>

      <div className="flow-stage">
        <h3 className="stage-label">Recorded fields<span className="stage-count">4 fields</span></h3>
        <ul className="stage-nodes">{map.records.map(({ key, label, field, ok, gap, unknown }) =>
          <li key={key} className={nodeClass(`record:${key}`)} data-node={`record:${key}`}>
            <span className="node-label">{label}</span><span className="node-field">{field}</span>
            <span className="node-note">{ok} clear · {gap} gap · {unknown} unknown</span>
          </li>)}</ul>
      </div>

      <div className="flow-stage">
        <h3 className="stage-label">Findings<span className="stage-count">{findingsTotal} on {flagged} {flagged === 1 ? 'device' : 'devices'}</span></h3>
        <ul className="stage-nodes">{map.categories.map(({ key, label, count, gaps, unknowns }) => <li key={key}>
          <button type="button" className={nodeClass(`category:${key}`)} data-node={`category:${key}`} aria-pressed={active === key} onClick={() => setPicked(key)}>
            <span className="node-label">{label}</span><span className="node-count">{count}</span>
            <span className="node-note">{count ? [gaps && `${gaps} recorded ${gaps === 1 ? 'gap' : 'gaps'}`, unknowns && `${unknowns} to verify`].filter(Boolean).join(' · ') : 'None recorded'}</span>
          </button>
        </li>)}</ul>
      </div>

      <div className="flow-stage">
        <h3 className="stage-label">Next steps</h3>
        <ul className="stage-nodes">{map.categories.map(({ key, action }) => <li key={key} className={nodeClass(`action:${key}`)} data-node={`action:${key}`}>
          <CornerDownRight size={14} aria-hidden="true" /><span className="node-label">{action}</span>
        </li>)}</ul>
      </div>
    </div>

    {selected ? <div className="flow-trace" role="group" aria-label={`Selected trace: ${selected.label}`}>
      <div><span className="detail-label">Rule</span><p style={{ color: 'var(--text-primary)' }}>{selected.rule}</p></div>
      <div><span className="detail-label">Devices · {selected.assets.length}</span>
        {selected.assets.length ? <ul className="trace-devices">
          {selected.assets.slice(0, maxDevices).map((asset) => <li key={asset.id}><button type="button" className="chip-button" onClick={(event) => onSelect(asset.id, event.currentTarget)}>{asset.name}</button></li>)}
          {selected.assets.length > maxDevices && <li className="meta">and {selected.assets.length - maxDevices} more</li>}
        </ul> : <p>No recorded values match this rule now.</p>}
      </div>
      <div><span className="detail-label">Recommended next step</span>
        {(selected.actions.length ? selected.actions : [selected.action + '.']).map((action) => <p key={action}>{action}</p>)}</div>
      {selected.count > 0 && <button type="button" className="button secondary compact" onClick={() => onFindings(selected.key)}>
        View {selected.count === 1 ? 'this finding' : `these ${selected.count} findings`} <ArrowRight size={14} aria-hidden="true" /></button>}
    </div> : <p className="flow-trace">{rows.length ? 'No findings from the recorded information. Select a category to see its rule.' : 'Add a device to see how its recorded values lead to findings.'}</p>}
  </section>
}
