import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ArrowRight, Command as CommandIcon, Flag, Laptop, ListChecks, Search, Users, Zap } from 'lucide-react'
import { useAppState } from '../../app/AppState'
import { Modal } from '../../ui/Modal'
import { commandIndex, commandResults } from './commandResults'
import type { Command, Destination, SearchScope } from './commandResults'

const icons = { Devices: Laptop, Findings: Flag, Tickets: ListChecks, People: Users, Actions: Zap, 'Go to': ArrowRight }

export function CommandDialog({ destinations, scope, close, select }: {
  destinations: Destination[]; scope?: SearchScope; close: () => void; select: (command: Command) => void
}) {
  const { rows, findingHistory, workTickets, members, loading, loadError, reload } = useAppState()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string>()
  const list = useId()
  const scopeHint = useId()
  const results = useRef<HTMLDivElement>(null)
  const displayRecords = !loading && !loadError
  const index = useMemo(() => commandIndex({
    rows: displayRecords ? rows : [], history: displayRecords ? findingHistory : [],
    tickets: scope?.role !== 'viewer' && displayRecords ? workTickets ?? [] : [],
    members: scope?.role !== 'viewer' && displayRecords ? members : [],
  }, scope), [rows, findingHistory, workTickets, members, displayRecords, scope])
  const groups = commandResults(loadError || loading ? [] : index, destinations, query)
  const options = groups.flatMap(({ commands }) => commands)
  const active = options.find(({ id }) => id === picked) ?? options[0]
  const optionId = (id: string) => list + '-' + id
  const count = groups.reduce((sum, group) => sum + group.total, 0)

  const activeId = active && optionId(active.id)
  useLayoutEffect(() => {
    const dialog = results.current?.closest('dialog')
    const viewport = window.visualViewport
    if (!dialog || !viewport) return
    const fit = () => {
      dialog.style.setProperty('--command-viewport-height', `${viewport.height}px`)
      dialog.style.setProperty('--command-viewport-top', `${viewport.offsetTop}px`)
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [])

  useEffect(() => {
    const scroll = results.current
    const option = activeId && document.getElementById(activeId)
    if (!scroll || !option) return
    const frame = scroll.getBoundingClientRect()
    const row = option.getBoundingClientRect()
    if (row.bottom > frame.bottom) scroll.scrollTop += row.bottom - frame.bottom
    else if (row.top < frame.top) scroll.scrollTop += row.top - frame.top
  }, [activeId])

  function onKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && active) {
      event.preventDefault()
      select(active)
    }
    if (!options.length || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    const position = active ? options.indexOf(active) : -1
    const step = event.key === 'ArrowDown' ? 1 : options.length - 1
    setPicked(options[(position + step) % options.length].id)
  }

  return <Modal title="Search" className="command-dialog" onClose={close}>
    <div className="command-field">
      <Search size={20} aria-hidden="true" />
      <input className="input" data-initial-focus role="combobox" autoComplete="off" autoCorrect="off" spellCheck={false}
        aria-label="Search commands and records" aria-describedby={scopeHint} aria-expanded={!!options.length}
        aria-controls={list} aria-haspopup="listbox" aria-autocomplete="list"
        aria-activedescendant={activeId} value={query}
        placeholder={scope && scope.role !== 'viewer' ? 'Search devices, findings, tickets…' : 'Search devices and findings…'}
        enterKeyHint="search" onKeyDown={onKey} onChange={(event) => { setPicked(undefined); setQuery(event.target.value) }} />
    </div>
    <p className="command-scope" id={scopeHint}>{scope
      ? 'Searches records already loaded in this organization.'
      : 'Searches fictional records in this browser.'}</p>
    {loadError && <div className="command-state"><p role="alert">Records couldn’t be loaded. Page shortcuts are still available.</p>
      <button className="button secondary compact" type="button" onClick={reload}>Try again</button></div>}
    {loading && !loadError && <p className="command-state" role="status">Loading searchable records…</p>}
    {displayRecords && !rows.length && !query.trim() && <p className="command-state">No device records yet. Choose a page or an available action below.</p>}
    {displayRecords && query.trim() && !options.length && <div className="command-state" role="status">
      <strong>No matching results</strong><p>Try a device name, a finding or a page.</p>
    </div>}
    <div className="command-announcement sr-only" role="status">{query.trim() && !!options.length &&
      (count === options.length ? `${count} results` : `Showing ${options.length} of ${count} matches. Refine your search for more specific results.`)}</div>
    <div className="command-results" id={list} ref={results} role={options.length ? 'listbox' : undefined} aria-label={options.length ? 'Search results' : undefined}>
      {groups.map(({ label, commands, total }) => {
        const Icon = icons[label]
        return <div className="command-group" role="group" aria-label={label} key={label}>
          <p className="command-group-label" aria-hidden="true">{label}{total > commands.length && <span>{commands.length} of {total} · Refine search</span>}</p>
          {commands.map((command) => <div key={command.id} id={optionId(command.id)} role="option" aria-selected={active?.id === command.id}
            className="command-option" onMouseDown={(event) => event.preventDefault()} onClick={() => select(command)}>
            <Icon size={17} aria-hidden="true" />
            <div><strong>{command.label}</strong>{command.description && <span>{command.description}</span>}</div>
            <ArrowRight className="command-enter" size={15} aria-hidden="true" />
          </div>)}
        </div>
      })}
    </div>
    <footer className="command-footer"><CommandIcon size={14} aria-hidden="true" /><span>↑ ↓ to move</span><span>Enter to open</span><span>Esc to close</span></footer>
  </Modal>
}
