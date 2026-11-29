import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Search } from 'lucide-react'
import { useAppState } from '../../app/AppState'
import { Modal } from '../../ui/Modal'
import type { Command, Destination, SearchScope } from './commandResults'
import './command-search.css'

const CommandDialog = lazy(async () => ({ default: (await import('./CommandDialog')).CommandDialog }))
const apple = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform)

export function CommandSearch({ destinations, scope }: { destinations: Destination[]; scope?: SearchScope }) {
  const { openDialog, openDevice, openDevicePage, openReturn, focusHeading } = useAppState()
  const [openKey, setOpenKey] = useState<string>()
  const opener = useRef<HTMLElement | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const [mac] = useState(apple)

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return
      const paletteKey = event.key.toLowerCase() === 'k' && (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
      const insideModal = document.querySelector('dialog[open]')
      if (paletteKey && !insideModal) {
        event.preventDefault()
        opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : trigger.current
        setOpenKey(location.key)
      }
      const target = event.target
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !insideModal && target instanceof HTMLElement &&
        !target.closest('input, textarea, select, [contenteditable]')) {
        const input = document.getElementById('device-register-search')
        if (input instanceof HTMLInputElement) { event.preventDefault(); input.focus() }
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [mac, location.key])

  function close() {
    setOpenKey(undefined)
    requestAnimationFrame(() => {
      const previous = opener.current
      const target = previous?.isConnected ? previous : trigger.current
      target?.focus({ preventScroll: true })
    })
  }

  function select({ target }: Command) {
    setOpenKey(undefined)
    const button = trigger.current ?? undefined
    if ('dialog' in target) openDialog(target.dialog, button)
    else if ('device' in target) {
      if (target.returnDevice) openReturn(target.device, button)
      else if (scope) openDevicePage(target.device, button, target.finding)
      else openDevice(target.device, button, target.finding)
    } else {
      navigate(target.page)
      requestAnimationFrame(() => {
        if (!document.querySelector('dialog[open], .work-pane')) focusHeading()
      })
    }
  }

  return <>
    <button ref={trigger} type="button" className="command-trigger button secondary" aria-label={scope ? 'Search workspace' : 'Search demo'}
      aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'} aria-haspopup="dialog" onClick={(event) => {
        opener.current = event.currentTarget
        setOpenKey(location.key)
      }}>
      <Search size={17} aria-hidden="true" /><span>Search</span>
      <kbd aria-hidden="true">{mac ? '⌘ K' : 'Ctrl K'}</kbd>
    </button>
    {openKey === location.key && <Suspense fallback={<Modal title="Search" className="command-dialog" onClose={close}>
      <p role="status" className="command-state">Opening search…</p>
    </Modal>}>
      <CommandDialog destinations={destinations} scope={scope} close={close} select={select} />
    </Suspense>}
  </>
}
