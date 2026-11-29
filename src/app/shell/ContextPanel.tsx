import { X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { loopFocus } from '../../ui/focusLoop'

/**
 * Side panel for the selected record. Docked beside the content at 1200px and wider (a complementary
 * landmark the page stays usable beside); below that a modal overlay or sheet, so focus stays inside it.
 * Escape closes it in both forms; the caller returns focus to what opened it.
 */
export function ContextPanel({ docked, title, subtitle, lead, children, footer, onClose, panelKey }: {
  docked: boolean; title: string; subtitle?: ReactNode; lead?: ReactNode; children: ReactNode; footer?: ReactNode
  onClose: () => void; panelKey: string
}) {
  const heading = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const aside = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    if (docked) return
    const node = dialog.current!
    node.showModal()
    node.querySelector<HTMLElement>('h2')?.focus()
    return () => { node.close() }
  }, [docked])

  // Docked: move focus to the panel's heading when a record opens, so the change is announced.
  useEffect(() => {
    if (docked) aside.current?.querySelector<HTMLElement>('h2')?.focus()
  }, [docked, panelKey])

  const content = <>
    <div className="panel-head technical-grid">
      {lead}
      <div className="panel-title"><h2 id={heading} tabIndex={-1}>{title}</h2>{subtitle}</div>
      <button className="icon-button compact" type="button" aria-label="Close panel" onClick={onClose}><X size={18} aria-hidden="true" /></button>
    </div>
    <div className="panel-body" role="region" aria-label={`${title} details`} tabIndex={0}>{children}</div>
    {footer && <div className="panel-foot">{footer}</div>}
  </>

  if (docked) return <aside ref={aside} className="context-panel" aria-labelledby={heading} data-device-panel=""
    onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose() } }}>{content}</aside>
  return <dialog ref={dialog} className="context-panel panel-dialog" aria-labelledby={heading} data-device-panel=""
    onKeyDown={loopFocus} onCancel={(event) => { event.preventDefault(); onClose() }}>{content}</dialog>
}
