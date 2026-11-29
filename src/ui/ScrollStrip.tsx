import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/** A horizontal option strip with visible controls when its viewport clips the options. */
export function ScrollStrip({ label, className, selected, children }: {
  label: string; className: string; selected: string; children: ReactNode
}) {
  const id = useId()
  const shell = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ fits: true, start: true, end: true })

  function measure() {
    const node = strip.current
    if (!node || !shell.current) return
    const next = {
      fits: node.scrollWidth <= shell.current.clientWidth + 1,
      start: node.scrollLeft <= 1,
      end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 1,
    }
    setEdges((current) => current.fits === next.fits && current.start === next.start && current.end === next.end ? current : next)
  }

  useEffect(() => { measure() }, [children])

  useEffect(() => {
    const observer = new ResizeObserver(measure)
    if (shell.current && strip.current) {
      observer.observe(shell.current)
      observer.observe(strip.current)
    }
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const node = strip.current
    const active = node?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (node && active && !edges.fits) {
      const viewport = node.getBoundingClientRect()
      const box = active.getBoundingClientRect()
      if (box.left < viewport.left) node.scrollLeft += box.left - viewport.left
      else if (box.right > viewport.right) node.scrollLeft += box.right - viewport.right
    }
  }, [selected, edges.fits])

  const step = (direction: number) => {
    const node = strip.current
    if (node) node.scrollBy({ left: direction * Math.max(1, node.clientWidth * .85) })
  }

  return <div className="scroll-strip" data-overflow={!edges.fits ? '' : undefined} ref={shell}>
    {!edges.fits && <button type="button" className="scroll-strip-arrow" aria-label={`Show earlier options for ${label}`}
      aria-controls={id} aria-disabled={edges.start} onClick={() => { if (!edges.start) step(-1) }}><ChevronLeft size={16} aria-hidden="true" /></button>}
    <div id={id} ref={strip} onScroll={measure} className={className} role="group" aria-label={label}>{children}</div>
    {!edges.fits && <button type="button" className="scroll-strip-arrow" aria-label={`Show more options for ${label}`}
      aria-controls={id} aria-disabled={edges.end} onClick={() => { if (!edges.end) step(1) }}><ChevronRight size={16} aria-hidden="true" /></button>}
  </div>
}
