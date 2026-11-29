import { memo, useEffect, useId, useMemo, useRef } from 'react'
import { coverageBands, coverageStates } from '../../domain/coverage'
import type { CoverageModel } from '../../domain/coverage'
import type { ControlState } from '../../domain/insights'

const center = 150
const radii = [[131, 138], [112, 127], [95, 110], [78, 93]] as const
const turn = 2 * Math.PI
const point = (radius: number, angle: number) =>
  `${(center + radius * Math.sin(angle)).toFixed(2)} ${(center - radius * Math.cos(angle)).toFixed(2)}`

function arc(inner: number, outer: number, start: number, end: number) {
  const stop = Math.min(end, start + turn - 0.0001)
  const large = Number(stop - start > Math.PI)
  return `M${point(outer, start)}A${outer} ${outer} 0 ${large} 1 ${point(outer, stop)}L${point(inner, stop)}A${inner} ${inner} 0 ${large} 0 ${point(inner, start)}Z`
}

function drawGroups(model: CoverageModel) {
  const gap = model.ring.length > 1 ? Math.min(.045, turn * .16 / model.ring.length) : 0
  const unit = (turn - gap * model.ring.length) / model.count
  let start = gap / 2
  return model.ring.map((group) => {
    const end = start + unit * group.segments.length
    const outlines = new Map<string, string>()
    const fills = { gap: '', unknown: '', ok: '' }
    if (model.aggregated) {
      coverageBands.forEach((key, index) => {
        const [inner, outer] = radii[index]
        let offset = start
        for (const state of coverageStates) {
          const width = group.bands[key][state] * unit
          if (width) fills[state] += arc(inner, outer, offset, offset + width)
          offset += width
        }
      })
    } else {
      const inset = Math.min(.011, unit * .12)
      group.segments.forEach(({ id, bands }, offset) => {
        const left = start + unit * offset + inset
        const right = left + unit - 2 * inset
        coverageBands.forEach((key, index) => {
          const [inner, outer] = radii[index]
          fills[bands[key]] += arc(inner, outer, left, right)
        })
        outlines.set(id, arc(75, 141, left - inset / 2, right + inset / 2))
      })
    }
    const track = arc(144, 146, start, end)
    start = end + gap
    return { group, track, fills, outlines }
  })
}

const BandFills = memo(function BandFills({ fills, hatch }: { fills: Record<ControlState, string>; hatch: string }) {
  return coverageStates.map((state) => fills[state] && <path key={state} className={`coverage-${state}`}
    d={fills[state]} fill={state === 'unknown' ? `url(#${hatch})` : undefined} />)
})

export function CoverageRing({ model, highlighted }: { model: CoverageModel; highlighted?: string }) {
  const hatch = useId()
  const ring = useRef<SVGSVGElement>(null)
  const previous = useRef(model)
  useEffect(() => {
    if (previous.current === model) return
    previous.current = model
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = ring.current?.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' })
    return () => animation?.cancel()
  }, [model])
  const groups = useMemo(() => drawGroups(model), [model])
  const highlightedGroup = highlighted ? model.groupByDevice.get(highlighted) : undefined
  const chosen = highlightedGroup && (model.ring.includes(highlightedGroup) ? highlightedGroup : model.ring.at(-1))
  return <svg ref={ring} className="coverage-ring" viewBox="0 0 300 300" aria-hidden="true" focusable="false"
    data-highlight={chosen ? '' : undefined}>
    <defs>
      <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect className="coverage-hatch" width="5" height="5" />
        <path className="coverage-hatch-line" d="M0 0v5" />
      </pattern>
    </defs>
    {groups.map(({ group, track, fills, outlines }, index) => <g key={index} className="coverage-group" data-selected={group === chosen ? '' : undefined}>
      <BandFills fills={fills} hatch={hatch} />
      <path d={track} className="coverage-track" />
      {group === chosen && highlighted && outlines.has(highlighted) &&
        <path d={outlines.get(highlighted)} className="coverage-selection" />}
    </g>)}
  </svg>
}
