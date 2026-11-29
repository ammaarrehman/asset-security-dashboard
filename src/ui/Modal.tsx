import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { loopFocus } from './focusLoop'

/** Native modal dialog: focus is contained by the browser; Escape and the close button call onClose. */
export function Modal({ title, description, children, onClose, wide = false, className }: {
  title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean; className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const help = useId()
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    node.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    return () => { node.close() }
  }, [])
  return <dialog ref={dialog} className={['modal', wide && 'modal-wide', className].filter(Boolean).join(' ')} aria-labelledby={heading}
    aria-describedby={description ? help : undefined} onKeyDown={loopFocus} onCancel={(event) => { event.preventDefault(); onClose() }}>
    <div className="modal-header">
      <div className="modal-title"><h2 id={heading}>{title}</h2>{description && <p id={help}>{description}</p>}</div>
      <button className="icon-button compact" type="button" aria-label="Close dialog" onClick={onClose}><X size={18} aria-hidden="true" /></button>
    </div>
    {children}
  </dialog>
}

/** Destructive confirmations name the object and the consequence; focus starts on Cancel. */
export function ConfirmDialog({ title, description, action, danger = true, pending = false, onClose, onConfirm }: {
  title: string; description: string; action: string; danger?: boolean; pending?: boolean
  onClose: () => void; onConfirm: () => void | Promise<string | undefined>
}) {
  const error = useRef<HTMLParagraphElement>(null)
  return <Modal title={title} description={description} onClose={onClose}>
    <p ref={error} className="confirmation-error field-error" role="alert" />
    <div className="modal-footer">
      <button className="button secondary" data-initial-focus type="button" onClick={onClose}>Cancel</button>
      <button className={danger ? 'button danger' : 'button primary'} type="button" disabled={pending} onClick={async () => {
        if (error.current) error.current.textContent = ''
        const message = await onConfirm()
        if (message && error.current) error.current.textContent = message
      }}>{action}</button>
    </div>
  </Modal>
}
