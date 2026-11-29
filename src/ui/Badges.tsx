import { Check, CircleAlert, CircleCheck, CircleHelp, Clock, Laptop, Minus, Monitor, Network, Package, RotateCcw, Server, Smartphone, TriangleAlert } from 'lucide-react'
import type { Asset, DeviceType } from '../domain/assets'
import { controls, controlState, recordedEvidence, recordFields } from '../domain/insights'
import { historyLabels } from '../domain/findingHistory'
import type { HistoryState } from '../domain/findingHistory'
import type { ControlState } from '../domain/insights'
import { statusLabels } from '../domain/security'
import type { Finding, SecurityStatus } from '../domain/security'

export const deviceIcons = { Laptop, Desktop: Monitor, Server, Mobile: Smartphone, Network, Other: Package }
export const statusIcons = { healthy: CircleCheck, attention: CircleAlert, unknown: CircleHelp }
const stateIcons = { ok: Check, gap: TriangleAlert, unknown: Minus }
const lifecycleIcons = { new: CircleAlert, ongoing: Clock, reopened: RotateCcw, resolved: Check }

export function DeviceIcon({ type, size = 16 }: { type: DeviceType; size?: number }) {
  const Icon = deviceIcons[type]
  return <Icon className="device-icon" size={size} strokeWidth={1.75} aria-hidden="true" />
}

/** Status is always an icon, words, and a color together. */
export function StatusBadge({ status }: { status: SecurityStatus }) {
  const Icon = statusIcons[status]
  return <span className={`badge ${status}`}><Icon size={14} strokeWidth={2} aria-hidden="true" />{statusLabels[status]}</span>
}

export function FindingKind({ kind }: { kind: Finding['kind'] }) {
  const Icon = kind === 'gap' ? TriangleAlert : CircleHelp
  return <span className={`badge ${kind}`}><Icon size={14} strokeWidth={2} aria-hidden="true" />{kind === 'gap' ? 'Recorded gap' : 'Needs verification'}</span>
}

export function FindingLifecycle({ state }: { state: HistoryState }) {
  const Icon = lifecycleIcons[state]
  return <span className="history-state" data-state={state}><Icon size={13} aria-hidden="true" />{historyLabels[state]}</span>
}

/** A finding by name: its kind shown by icon shape and color, and stated in words for screen readers. */
export function FindingTag({ finding }: { finding: Finding }) {
  const Icon = finding.kind === 'gap' ? TriangleAlert : CircleHelp
  return <span className={`badge ${finding.kind}`}><Icon size={14} strokeWidth={2} aria-hidden="true" />{finding.title}
    <span className="sr-only"> ({finding.kind === 'gap' ? 'recorded gap' : 'needs verification'})</span></span>
}

export function StateGlyph({ state }: { state: ControlState }) {
  const Icon = stateIcons[state]
  return <span className={`state-glyph ${state}`}><Icon size={13} strokeWidth={2.4} aria-hidden="true" /></span>
}

/**
 * The signature element: the three recorded controls in fixed order. Each has its full text for screen
 * readers; on phones the short names show beside the marks; elsewhere the column header's toggletip
 * explains the order and the marks.
 */
export function ControlStrip({ asset }: { asset: Asset }) {
  return <span className="control-strip">
    {controls.map(({ key, label, short }) => <span key={key} className="control-mark">
      <StateGlyph state={controlState(asset, key)} />
      <span className="control-name" aria-hidden="true">{short}</span>
      <span className="sr-only">{label}: {asset[key]}. </span>
    </span>)}
  </span>
}

/** The key to the control strip, shown in toggletips. */
export function ControlLegend() {
  return <>
    <p>Three marks per device, always in this order:</p>
    <ol className="legend-order">{controls.map(({ key, label }) => <li key={key}>{label}</li>)}</ol>
    <ul className="legend-key">
      <li><StateGlyph state="ok" /> Recorded as in place</li>
      <li><StateGlyph state="gap" /> Recorded gap</li>
      <li><StateGlyph state="unknown" /> Unknown, needs verification</li>
    </ul>
  </>
}

export function Evidence({ asset, finding }: { asset: Asset; finding: Finding }) {
  return <ul className="evidence" aria-label="Recorded values">
    {recordedEvidence(asset, finding).map(({ field, value }) => <li key={field} className="evidence-chip">
      <span className="evidence-field">{recordFields.find((item) => item.field === field)?.label ?? field}</span><span className="evidence-value">{value}</span>
    </li>)}
  </ul>
}
