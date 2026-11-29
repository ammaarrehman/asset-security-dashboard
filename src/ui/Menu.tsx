import { Check } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

type Option<T extends string> = { value: T; label: string }

/** A single-choice menu (menuitemradio). Arrow keys move, Enter or Space chooses, Escape closes and returns focus. */
export function ChoiceMenu<T extends string>({ label, icon, options, value, onChange, buttonClass, buttonLabel }: {
  label: string; icon?: ReactNode; options: Option<T>[]; value: T; onChange: (value: T) => void; buttonClass: string; buttonLabel: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const items = () => [...list.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
    const entries = items()
    const initial = entries.find((item) => item.getAttribute('aria-checked') === 'true') ?? entries[0]
    initial?.focus()
    const outside = (event: PointerEvent) => {
      if (!list.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function onKey(event: React.KeyboardEvent) {
    const items = [...list.current!.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
    const index = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      items[event.key === 'Home' ? 0 : items.length - 1].focus()
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault()
      setOpen(false)
      if (event.key === 'Escape') button.current?.focus()
    }
  }

  return <div className="menu">
    <button ref={button} type="button" className={buttonClass} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={label} onClick={() => setOpen(!open)}
      onKeyDown={(event) => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } }}>
      {icon}{buttonLabel}
    </button>
    {open && <div ref={list} id={id} className="menu-list" role="menu" aria-label={label} onKeyDown={onKey}>
      {options.map((option) => <button key={option.value} type="button" role="menuitemradio" className="menu-item" tabIndex={-1}
        aria-checked={option.value === value} onClick={() => { button.current?.focus(); setOpen(false); onChange(option.value) }}>
        <span className="check">{option.value === value && <Check size={14} aria-hidden="true" />}</span>{option.label}
      </button>)}
    </div>}
  </div>
}

type Action = { label: string; icon?: ReactNode; onSelect: () => void; disabled?: boolean }

/** A menu of commands (menuitem). Same keyboard model as ChoiceMenu; opens below its button. */
export function ActionMenu({ label, accessibleLabel = label, icon, items, buttonClass }: {
  label: string; accessibleLabel?: string; icon?: ReactNode; items: Action[]; buttonClass: string
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    list.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus()
    const outside = (event: PointerEvent) => {
      if (!list.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function onKey(event: React.KeyboardEvent) {
    const entries = [...list.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')]
    const index = entries.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      entries[(index + (event.key === 'ArrowDown' ? 1 : entries.length - 1)) % entries.length]?.focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      entries[event.key === 'Home' ? 0 : entries.length - 1]?.focus()
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault()
      button.current?.focus()
      setOpen(false)
    }
  }

  return <div className="menu">
    <button ref={button} type="button" className={buttonClass} aria-label={accessibleLabel} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)}
      onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } }}>
      <span className="menu-label">{label}</span>{icon}
    </button>
    {open && <div ref={list} id={id} className="menu-list down" role="menu" aria-label={accessibleLabel} onKeyDown={onKey}>
      {items.map((item) => <button key={item.label} type="button" role="menuitem" className="menu-item" tabIndex={-1}
        aria-disabled={item.disabled || undefined}
        onClick={() => {
          if (item.disabled) return
          button.current?.focus()
          setOpen(false)
          item.onSelect()
        }}>
        <span className="check">{item.icon}</span>{item.label}
      </button>)}
    </div>}
  </div>
}
