import { Maximize, Minus, Plus } from 'lucide-react'
import { memo, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { statusLabels } from '../../domain/security'
import { clipMapLabel, custodySummary, findingSummary, isMissingGroup, placeMapLabels, taskSummary } from './mapModel'
import type { Grouping, LabelNode } from './mapModel'
import { CustodyDot, MarkShape } from './OrbitMarks'
import { arcPath, orbitRadii, orbitRules, polar, radialSlots, sectorSummary, strokeArc } from './orbitModel'
import type { OrbitLayout, OrbitSector } from './orbitModel'
import { cameraLimits, useMapCamera } from './useMapCamera'

const R = orbitRadii
const reach = R.ring + 30
const bounds = { left: -reach, right: reach, top: -reach, bottom: reach }

export function OrbitView({ name, layout, organizationTotal, limited, grouping, selectedGroup, activeId, expanded, matches, onGroup, onActive, onDevice }: {
  name: string
  layout: OrbitLayout
  organizationTotal: number
  limited: boolean
  grouping: Grouping
  selectedGroup?: string
  activeId?: string
  expanded?: string
  /** Devices that match the search and status filter, or null when nothing is filtered. */
  matches: ReadonlySet<string> | null
  onGroup: (id: string | undefined) => void
  onActive: (id: string | undefined) => void
  onDevice: (id: string, opener: HTMLElement) => void
}) {
  const region = useRef<HTMLDivElement>(null)
  const hatch = useId()
  const camera = useMapCamera(region, bounds, { x: 40, y: 32 }, expanded)
  const { scale, position, inView } = camera
  const [hoverGroup, setHoverGroup] = useState<string>()
  const [hoverDevice, setHoverDevice] = useState<string>()

  const index = useMemo(() => {
    const sectors = new Map<string, OrbitSector>()
    const marks = new Map<string, { sector: OrbitSector; angle: number; at: { x: number; y: number } }>()
    for (const sector of layout.sectors) {
      sectors.set(sector.group.id, sector)
      for (const device of sector.group.devices) sectors.set(device.asset.id, sector)
      for (const { device, angle, at } of sector.marks) marks.set(device.asset.id, { sector, angle, at })
    }
    return { sectors, marks }
  }, [layout])

  const active = hoverDevice ?? activeId
  const activeMark = active ? index.marks.get(active) : undefined
  const focusSector = index.sectors.get(hoverGroup ?? selectedGroup ?? '') ??
    (hoverDevice ? index.sectors.get(hoverDevice) :
      layout.aggregated && active && (!matches || matches.has(active)) ? index.sectors.get(active) : undefined)
  const mark = layout.mark
  const pixels = layout.spacing * scale
  const target = Math.max(16, Math.min(28, pixels - 2))
  // Marks are their own targets only when neighbours are far enough apart on screen not to overlap.
  const targetable = layout.selectable && pixels >= 18

  const labels = useMemo(() => {
    const nodes: LabelNode[] = []
    if (activeMark) nodes.push({
      id: active!, name: activeMark.sector.group.devices.find(({ asset }) => asset.id === active)!.asset.name,
      at: activeMark.at, radius: mark * scale * 0.9 + 6, font: 13, slots: radialSlots(activeMark.angle, true), hub: true, clip: 40,
    })
    for (const sector of layout.sectors) nodes.push({
      id: sector.group.id, name: sector.group.name, detail: `${sector.counts.attention} with gaps`, at: sector.at,
      radius: 16, font: 13, hub: true, slots: radialSlots(sector.angle, false),
    })
    const named = layout.total <= 16 ? layout.sectors : focusSector && focusSector.marks.length <= 18 ? [focusSector] : []
    for (const sector of named) for (const { device, angle, at } of sector.marks) {
      if (device.asset.id !== active) nodes.push({
        id: device.asset.id, name: device.asset.name, at, radius: mark * scale * 0.9 + 6, font: 12, slots: radialSlots(angle, true),
      })
    }
    if (layout.aggregated) for (const sector of layout.sectors) for (const band of sector.bands) {
      const angle = (band.start + band.end) / 2
      const count = band.counts.attention + band.counts.unknown + band.counts.healthy
      nodes.push({ id: band.id, name: `${clipMapLabel(band.name)} · ${count}`, at: polar(angle, R.ring), radius: R.band * scale + 4, font: 12, slots: radialSlots(angle, true) })
    }
    const glyphs = layout.sectors.flatMap(({ marks }) => marks.map(({ device, at }) => ({
      id: device.asset.id, name: '', at, radius: mark * scale * 0.75, font: 0,
    })))
    glyphs.push({ id: 'hub', name: '', at: { x: 0, y: 0 }, radius: R.hub * scale + 4, font: 0 })
    return placeMapLabels(nodes, scale, camera.frame, glyphs)
  }, [layout, active, activeMark, focusSector, mark, scale, camera.frame])

  function label(id: string, text: string, at: { x: number; y: number }, font = 12, detail?: string, strong = false, clip?: number) {
    const place = labels.get(id)
    if (!place || !inView(at, 4)) return null
    const size = font / scale
    const lift = detail ? (font + 4) / 2 / scale : 0
    return <text key={id} x={at.x + place.x} y={at.y + place.y - lift} textAnchor={place.anchor} dominantBaseline="central"
      fontSize={size} className={strong ? 'orbit-label-strong' : undefined}>
      {clipMapLabel(text, clip)}
      {detail && <tspan className="orbit-label-detail" x={at.x + place.x} dy={(font + 4) / scale} fontSize={(font - 1) / scale}>{detail}</tspan>}
    </text>
  }

  const keeperWord = limited ? 'device type' : grouping === 'owner' ? 'team' : 'record keeper'
  const drilled = layout.total < organizationTotal
  const selectionHint = layout.aggregated ? `Above ${orbitRules.aggregateAbove} devices the ring shows totals. Choose devices in the list.` :
    drilled ? 'Choose devices in the list.' :
    !layout.selectable ? `Above ${orbitRules.selectableMarks} devices, select a ${keeperWord}, then choose devices in the list.` :
    targetable ? '' : 'Zoom in to select single devices, or choose them in the list.'
  return <div className="orbit-frame" data-aggregated={layout.aggregated} data-selectable={targetable}>
    <div className="orbit-viewport" ref={region} tabIndex={0} role="region" aria-label="Organization orbit"
      aria-describedby="orbit-keys" data-dragging={camera.dragging} {...camera.handlers}>
      <svg className="orbit-graph" aria-hidden="true" focusable="false">
        <defs>
          <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect className="orbit-hatch" width="5" height="5" />
            <path className="orbit-hatch-line" d="M0 0v5" />
          </pattern>
        </defs>
        <g className="orbit-camera" transform={`translate(${camera.x} ${camera.y}) scale(${scale})`}>
          <circle className="orbit-guide" r={R.ring} />
          <circle className="orbit-guide" r={R.keeper} />
          {focusSector && <path className="orbit-wedge" d={arcPath(R.hub + 6, R.ring + mark + 14, focusSector.start - 0.012, focusSector.end + 0.012)} />}
          <OrbitSectors layout={layout} focusSector={focusSector} matches={matches} hatch={hatch} />
          {activeMark && <g className="orbit-active">
            <line x1={activeMark.sector.at.x} y1={activeMark.sector.at.y} x2={activeMark.at.x} y2={activeMark.at.y} />
            <circle cx={activeMark.at.x} cy={activeMark.at.y} r={mark * 0.95 + 2 / scale} />
          </g>}
          {layout.sectors.map((sector) => label(sector.group.id, sector.group.name, sector.at, 13,
            `${sector.counts.attention} with gaps`, sector === focusSector))}
          {layout.sectors.flatMap(({ marks }) => marks.map(({ device, at }) =>
            label(device.asset.id, device.asset.name, at, device.asset.id === active ? 13 : 12, undefined, device.asset.id === active,
              device.asset.id === active ? 40 : undefined)))}
          {layout.sectors.flatMap(({ bands }) => bands.map((band) => {
            const count = band.counts.attention + band.counts.unknown + band.counts.healthy
            return label(band.id, `${clipMapLabel(band.name)} · ${count}`, polar((band.start + band.end) / 2, R.ring), 12)
          }))}
        </g>
      </svg>
      <div className="orbit-hub" style={position({ x: 0, y: 0 })} aria-hidden="true">
        <span className="orbit-hub-name">{clipMapLabel(name.split(/\s+/)[0] ?? '').slice(0, 12)}</span>
        <strong>{layout.total}</strong><span>{layout.total === 1 ? 'device' : 'devices'}</span>
      </div>
      {layout.sectors.map((sector) => {
        const { group } = sector
        const pressed = selectedGroup === group.id
        return <button key={group.id} type="button" className="orbit-keeper" style={position(sector.at)} hidden={!inView(sector.at)}
          data-group-node={group.id} data-missing={isMissingGroup(group.kind)} data-selected={pressed}
          aria-pressed={pressed} aria-label={`${group.name}, ${keeperWord}: ${sectorSummary(sector, organizationTotal, limited)}`}
          onFocus={() => setHoverGroup(group.id)} onBlur={() => setHoverGroup(undefined)}
          onPointerEnter={() => setHoverGroup(group.id)} onPointerLeave={() => setHoverGroup(undefined)}
          onClick={() => onGroup(pressed ? undefined : group.id)}>
          {group.devices.length}
        </button>
      })}
      {targetable && layout.sectors.flatMap(({ group, marks }) => marks.map(({ device, at }) => {
        const { asset, status } = device
        const description = [asset.name, statusLabels[status], findingSummary(device),
          ...(limited ? [] : [group.kind === 'member' ? `Record keeper: ${group.name}` : group.name, taskSummary(device)]),
          custodySummary(device, limited)].filter(Boolean).join(' · ')
        return <button key={asset.id} id={`orbit-device-${asset.id}`} type="button" className="orbit-device" hidden={!inView(at, target / 2 + 1)}
          style={{ ...position(at), width: target, height: target }}
          data-device-node={asset.id} data-status={status} data-selected={activeId === asset.id}
          data-match={!matches || matches.has(asset.id)} aria-label={description} title={description}
          aria-expanded={expanded === asset.id} aria-current={activeId === asset.id || undefined}
          onFocus={() => setHoverDevice(asset.id)} onBlur={() => setHoverDevice(undefined)}
          onPointerEnter={() => setHoverDevice(asset.id)} onPointerLeave={() => setHoverDevice(undefined)}
          onClick={(event) => { onActive(asset.id); onDevice(asset.id, event.currentTarget) }} />
      }))}
    </div>
    <div className="orbit-tools">
      <OrbitLegend limited={limited} grouping={grouping} layout={layout} />
      <div className="orbit-zoom" role="group" aria-label="Orbit view controls">
        <button type="button" className="button quiet icon-button" aria-label="Zoom out" title="Zoom out (minus)"
          onClick={() => camera.zoom(1 / cameraLimits.step)} disabled={camera.camera.zoom <= cameraLimits.min}><Minus size={17} aria-hidden="true" /></button>
        <span>{Math.round(camera.camera.zoom * 100)}%</span>
        <button type="button" className="button quiet icon-button" aria-label="Zoom in" title="Zoom in (plus)"
          onClick={() => camera.zoom(cameraLimits.step)} disabled={camera.camera.zoom >= cameraLimits.max}><Plus size={17} aria-hidden="true" /></button>
        <button type="button" className="button quiet" aria-label="Fit orbit" title="Fit orbit (Home)"
          onClick={camera.reset}><Maximize size={16} aria-hidden="true" /> Fit</button>
      </div>
      <p id="orbit-keys" className="orbit-hint">
        {drilled ? 'This orbit shows the selected group.' :
          `Arc length is each ${limited ? 'type’s' : grouping === 'owner' ? 'team’s' : 'keeper’s'} share of devices.`}
        {' '}Positions show grouping only.{selectionHint && ` ${selectionHint}`}
        {' '}Drag or use arrow keys to pan, plus and minus to zoom, Home to fit.
      </p>
    </div>
  </div>
}

/** Keep each sector's SVG in place as the highlight moves across the orbit. */
const OrbitSectors = memo(function OrbitSectors({ layout, focusSector, matches, hatch }: {
  layout: OrbitLayout; focusSector?: OrbitSector; matches: ReadonlySet<string> | null; hatch: string
}) {
  // At scale the arc and wedge carry grouping without a dense fan of device links.
  const showLinks = layout.total <= orbitRules.selectableMarks
  return <g className="orbit-base" data-dimmed={!!focusSector}>
    {layout.sectors.map((sector) => <g key={sector.group.id}
      className={sector === focusSector ? 'orbit-sector orbit-focus' : 'orbit-sector'} data-missing={isMissingGroup(sector.group.kind)}>
      <SectorLayer sector={sector} size={layout.mark} showLinks={showLinks} matches={matches} hatch={hatch} />
    </g>)}
  </g>
})

const SectorLayer = memo(function SectorLayer({ sector, size, showLinks, matches, hatch }: {
  sector: OrbitSector; size: number; showLinks: boolean; matches: ReadonlySet<string> | null; hatch: string
}) {
  const { marks, bands } = sector
  return <>
    <path className="orbit-arc" d={strokeArc(R.keeper, sector.start, sector.end)} />
    <line className="orbit-spoke" x1={0} y1={0} x2={sector.at.x} y2={sector.at.y} />
    {showLinks && <g className="orbit-links">
      {marks.map(({ device, at }) => <line key={device.asset.id} x1={sector.at.x} y1={sector.at.y} x2={at.x} y2={at.y}
        data-match={!matches || matches.has(device.asset.id)} />)}
    </g>}
    {bands.map((band) => {
      const unit = (band.end - band.start) / (band.counts.attention + band.counts.unknown + band.counts.healthy)
      let offset = band.start + 0.0025
      return <g key={band.id} className="orbit-band">
        {(['attention', 'unknown', 'healthy'] as const).map((status) => {
          const width = band.counts[status] * unit
          const from = offset
          offset += width
          return width > 0 && <path key={status} className={`orbit-band-${status}`} fill={status === 'unknown' ? `url(#${hatch})` : undefined}
            d={arcPath(R.ring - R.band / 2, R.ring + R.band / 2, from, Math.min(offset, band.end - 0.0025))} />
        })}
      </g>
    })}
    {marks.map(({ device, angle, at }) => {
      const tick = device.findingStates.new ? [polar(angle, R.ring - size * 0.95 - 1.5), polar(angle, R.ring - size * 0.95 - 1.5 - size * 0.75)] : undefined
      const dot = polar(angle, R.ring + size * 0.95 + 3)
      return <g key={device.asset.id} data-match={!matches || matches.has(device.asset.id)} data-mark={device.asset.id}>
        <MarkShape status={device.status} x={at.x} y={at.y} size={size} />
        <CustodyDot custody={device.asset.custody} x={dot.x} y={dot.y} size={size} />
        {tick && <line className="orbit-tick" x1={tick[0].x} y1={tick[0].y} x2={tick[1].x} y2={tick[1].y} strokeWidth={Math.max(1, size * 0.16)} />}
      </g>
    })}
  </>
})

function OrbitLegend({ limited, grouping, layout }: { limited: boolean; grouping: Grouping; layout: OrbitLayout }) {
  const missing = limited ? undefined : grouping === 'owner' ? 'Owner not recorded' : 'Unassigned'
  return <div className="orbit-legend" aria-label="Orbit legend" role="group">
    <ul>
      <li><Key><MarkShape status="attention" size={10} /></Key>Recorded gap</li>
      <li><Key><MarkShape status="unknown" size={10} /></Key>To verify</li>
      <li><Key><MarkShape status="healthy" size={10} /></Key>No gaps recorded</li>
      {!layout.aggregated && <>
        <li><Key><CustodyDot custody={{ id: null, status: 'issued', holder: null }} size={16} /></Key>Issued to a person</li>
        <li><Key><CustodyDot custody={{ id: null, status: 'return_requested', holder: null }} size={16} /></Key>Return requested</li>
        <li><Key><line className="orbit-tick" x1={0} y1={-4} x2={0} y2={4} strokeWidth={1.6} /></Key>New finding</li>
      </>}
      {missing && <li><Key><path className="orbit-arc orbit-arc-key" d="M-6 3Q0 -5 6 3" /></Key>{missing} (dashed)</li>}
    </ul>
  </div>
}

function Key({ children }: { children: ReactNode }) {
  return <svg className="orbit-key" width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true" focusable="false">{children}</svg>
}
