import { Info } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/**
 * A toggletip: a button that shows a short explanation on click, tap, Enter or Space, and closes on
 * Escape, a second press, or a press outside. It replaces native title tooltips, which keyboard and
 * touch users cannot open. Built on the Popover API, so it sits in the top layer and is never clipped
 * by a scrolling table.
 */
export function Toggletip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  // Mirrors the popover's state on the button, so the expanded state is in the DOM in every browser.
  const [open, setOpen] = useState(false)
  const place = (event: React.ToggleEvent<HTMLDivElement>) => {
    setOpen(event.newState === 'open')
    if (event.newState !== 'open' || !button.current) return
    const tip = event.currentTarget
    const anchor = button.current.getBoundingClientRect()
    const width = Math.min(320, window.innerWidth - 16)
    tip.style.width = `${width}px`
    tip.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`
    tip.style.top = `${anchor.bottom + 6}px`
  }
  return <>
    <button ref={button} type="button" className="toggletip-button" aria-label={label} aria-expanded={open} popoverTarget={id}><Info size={14} aria-hidden="true" /></button>
    <div id={id} popover="auto" className="toggletip" role="note" aria-label={label} onToggle={place}>{children}</div>
  </>
}
