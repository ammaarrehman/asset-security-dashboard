import { useState } from 'react'
import { coverageBands } from '../../domain/coverage'
import type { CoverageModel } from '../../domain/coverage'
import type { SecurityStatus } from '../../domain/security'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { CoverageRing } from './CoverageRing'

const bandNames = { reviewed: 'Review date', endpoint: 'Endpoint protection', patch: 'Patches', backup: 'Backups' }
const statuses = [
  { key: 'attention', label: 'Recorded gap', header: 'Gap' },
  { key: 'unknown', label: 'To verify', header: 'Verify' },
  { key: 'healthy', label: 'No gaps recorded', header: 'Clear' },
] as const

export function CoveragePanel({ model, by, highlighted, onInventory }: {
  model: CoverageModel; by: 'team' | 'type'; highlighted?: string; onInventory: (status?: SecurityStatus) => void
}) {
  const compact = !useMediaQuery('(min-width: 600px)')
  const [expanded, setExpanded] = useState<boolean>()
  const showTable = expanded ?? (!compact && model.table.length <= 16)
  const activeGroup = highlighted ? model.groupByDevice.get(highlighted) : undefined
  return <section className="home-coverage" aria-labelledby="coverage-title">
    <div className="section-head home-section-head">
      <h2 id="coverage-title">Recorded coverage</h2>
      <button className="text-link home-total" type="button" onClick={() => onInventory()}>
        <span className="sr-only">Total devices </span>{model.count} {model.count === 1 ? 'device' : 'devices'}
      </button>
    </div>
    <div className="coverage-figure">
      <div className="coverage-visual">
        <CoverageRing model={model} highlighted={highlighted} />
        <div className="coverage-center" aria-hidden="true">
          <span className="coverage-number">{model.counts.attention}</span>
          <span>With gaps</span>
          <span className="coverage-denominator">of {model.count} {model.count === 1 ? 'device' : 'devices'}</span>
        </div>
      </div>
      <div className="coverage-totals" role="group" aria-label="Recorded device totals">
        {statuses.map(({ key, label }) => <button type="button" key={key} className={`coverage-total ${key}`}
          aria-label={`${model.counts[key]} ${model.counts[key] === 1 ? 'device' : 'devices'} · ${label}`} onClick={() => onInventory(key)}>
          <span className="coverage-swatch" aria-hidden="true" /><span>{model.counts[key]} {label === 'Recorded gap' ? 'with a recorded gap' : label.toLowerCase()}</span>
        </button>)}
      </div>
    </div>
    <p className="coverage-order">Outside in · review date, endpoint, patches, backups</p>
    {model.aggregated && <p className="coverage-order">Bands show proportions for each group.</p>}
    <details className="coverage-details" open={showTable} onToggle={(event) => {
      if (event.currentTarget.open !== showTable) setExpanded(event.currentTarget.open)
    }}>
      <summary>Coverage by {by === 'team' ? 'team' : 'device type'}</summary>
      {showTable && <>
        <table className="coverage-table">
          <caption className="sr-only">Device status by {by === 'team' ? 'team' : 'device type'}</caption>
          <thead><tr><th scope="col">{by === 'team' ? 'Team' : 'Device type'}</th>
            {statuses.map(({ key, label, header }) => <th key={key} scope="col" aria-label={label}>{header}</th>)}</tr></thead>
          <tbody>{model.table.map((group) => <tr key={group.id ?? ''} data-highlighted={group === activeGroup ? '' : undefined}>
            <th scope="row">{group.label}</th>
            {statuses.map(({ key }) => <td key={key} className={group.counts[key] ? key : undefined}>{group.counts[key]}</td>)}
          </tr>)}</tbody>
        </table>
        <details className="coverage-bands">
          <summary>Counts by recorded field</summary>
          <table className="coverage-table">
            <caption className="sr-only">Counts for each ring band</caption>
            <thead><tr><th scope="col">Recorded field</th><th scope="col">Gap</th><th scope="col">Unknown</th><th scope="col">Clear</th></tr></thead>
            <tbody>{coverageBands.map((key) => <tr key={key}>
              <th scope="row">{bandNames[key]}</th>
              <td>{model.bands[key].gap}</td><td>{model.bands[key].unknown}</td><td>{model.bands[key].ok}</td>
            </tr>)}</tbody>
          </table>
        </details>
      </>}
    </details>
  </section>
}
