import { Check, TriangleAlert, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './shared-states.css'

export function LoadingPage({ title, label }: { title: string; label?: string }) {
  return <section className="page state-page">
    <div className="page-header"><h1 tabIndex={-1}>{title}</h1></div>
    <p role="status" className="muted">{label ?? `Loading ${title}…`}</p>
    <div className="record-skeleton" aria-hidden="true">
      {[0, 1, 2, 3].map((row) => <div key={row}><i /><i /><i /></div>)}
    </div>
  </section>
}

export function LoadFailure({ title, message, retry, action = 'Try again' }: {
  title: string; message: string; retry: () => void; action?: string
}) {
  return <section className="page state-page">
    <div className="page-header"><h1 tabIndex={-1}>{title}</h1></div>
    <div className="load-failure">
      <TriangleAlert size={20} aria-hidden="true" />
      <div><p role="alert">{message}</p>
        <p className="muted">Saved records are kept.</p>
        <button className="button secondary" type="button" onClick={retry}>{action}</button>
      </div>
    </div>
  </section>
}

export function Toast({ message, dismiss, phone }: { message: string; dismiss: () => void; phone: boolean }) {
  const [modal, setModal] = useState<HTMLDialogElement>()
  const timer = useRef<number>(undefined)
  const paused = useRef(false)
  const previousFocus = useRef<HTMLElement>(undefined)
  const start = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(dismiss, 6000)
  }
  const stop = () => window.clearTimeout(timer.current)
  useEffect(() => {
    if (!message) paused.current = false
    if (message && !paused.current) timer.current = window.setTimeout(dismiss, 6000)
    return () => window.clearTimeout(timer.current)
  }, [message, dismiss])

  useLayoutEffect(() => {
    if (!message) return
    const update = () => setModal(Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1))
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] })
    return () => observer.disconnect()
  }, [message])

  const notice = <div className="toast-region" data-phone-toast={phone ? '' : undefined} role="status" aria-live="polite">{message && <div className="toast" onPointerEnter={() => { paused.current = true; stop() }}
    onPointerLeave={(event) => {
      paused.current = event.currentTarget.contains(document.activeElement)
      if (!paused.current) start()
    }} onFocus={(event) => {
      if (event.relatedTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget)) previousFocus.current = event.relatedTarget
      paused.current = true
      stop()
    }} onBlur={(event) => {
      paused.current = event.currentTarget.matches(':hover') || event.currentTarget.contains(event.relatedTarget)
      if (!paused.current) start()
    }}>
      <Check size={16} aria-hidden="true" />
      <p>{message}</p>
      <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={() => {
        paused.current = false
        dismiss()
        requestAnimationFrame(() => {
          const opener = previousFocus.current
          const target = opener?.isConnected ? opener : modal?.querySelector<HTMLElement>('button') ?? document.querySelector<HTMLElement>('#main-content h1')
          target?.focus({ preventScroll: true })
        })
      }}><X size={16} aria-hidden="true" /></button>
    </div>}</div>
  return message && modal?.isConnected ? createPortal(notice, modal) : notice
}

export function ChangeConflict({ fields, at, discard }: { fields: string[]; at?: string; discard: () => void }) {
  const review = useRef<HTMLElement>(null)
  const warning = useId()
  useEffect(() => { review.current?.focus() }, [])
  return <section className="change-conflict" aria-label="Save conflict">
    <p id={warning} role="alert"><strong>This record changed.</strong> Your draft is still here. Review the latest changes before starting a new edit.</p>
    <details>
      <summary ref={review} aria-describedby={warning}>Review changes</summary>
      {at && <p>Latest update <time dateTime={at}>{new Date(at).toLocaleString('en-US', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
      })} UTC</time></p>}
      {fields.length ? <><p>Fields changed since you opened this editor</p><ul>{fields.map((field) => <li key={field}>{field}</li>)}</ul></> :
        <p>Field-level changes are unavailable in this view.</p>}
    </details>
    <button className="button secondary compact" type="button" onClick={discard}>Discard my edits</button>
  </section>
}

export function changedFields<T extends object>(original: T | undefined, latest: T | undefined, fields: Partial<Record<keyof T, string>>) {
  if (!original || !latest) return []
  return (Object.keys(fields) as (keyof T)[]).flatMap((field) => original[field] === latest[field] ? [] : [fields[field]!])
}
