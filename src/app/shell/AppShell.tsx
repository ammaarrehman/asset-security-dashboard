import { BookOpen, ChevronRight, CircleAlert, Ellipsis, Flag, History, House, Laptop, ListChecks, Menu, Network, PanelLeftClose, PanelLeftOpen, RotateCcw, Settings, SunMoon, X } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Location } from 'react-router'
import { brand } from '../../brand/brand'
import { BrandLockup, BrandMark } from '../../brand/BrandMark'
import { ChoiceMenu } from '../../ui/Menu'
import { useMediaQuery } from '../../ui/useMediaQuery'
import { themeChoices, useTheme } from '../theme'
import { Toast } from '../../ui/SharedStates'
import { CommandSearch } from '../../features/search/CommandSearch'
import type { SearchScope } from '../../features/search/commandResults'
import { loopFocus } from '../../ui/focusLoop'

export type WorkspaceShell = {
  name: string; switcher: ReactNode; actions: ReactNode; admin: boolean; readOnly: boolean; signOut: () => void; signingOut: boolean
}

const home = { to: '/', label: 'Home', icon: House }
const devices = { to: '/devices', label: 'Devices', icon: Laptop }
const findings = { to: '/findings', label: 'Findings', icon: Flag }
const work = { to: '/work', label: 'Work', icon: ListChecks }
const organization = { to: '/organization', label: 'Organization', icon: Network }
const activity = { to: '/activity', label: 'Activity', icon: History }
const settings = { to: '/settings', label: 'Settings', icon: Settings }
const method = { to: '/method', label: 'How findings work', icon: BookOpen }

type Entry = typeof home
const sidebarKey = 'asset-security-dashboard.sidebar'

function readRail() {
  try { return localStorage.getItem(sidebarKey) ?? 'auto' } catch { return 'auto' }
}

function isCurrent({ to }: Entry, page: Location) {
  return page.pathname === to || (to !== '/' && page.pathname.startsWith(to + '/'))
}

function NavItem({ entry, page, onNavigate, mine }: {
  entry: Entry; page: Location; onNavigate: () => void; mine?: number
}) {
  const { to, icon: Icon, label } = entry
  const count = to === work.to ? mine : undefined
  return <Link to={to} className="nav-item" aria-current={isCurrent(entry, page) ? 'page' : undefined}
    aria-label={label} aria-description={count === undefined ? undefined : count + ' assigned to you'}
    onClick={(event) => {
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate()
    }}>
    <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
    <span className="nav-label">{label}</span>
    {count !== undefined && <span className="nav-count" aria-hidden="true">{count} mine</span>}
  </Link>
}

function Navigation({ workspace, entries, page, mine, onNavigate, onClose, onReset, toggleRail, rail }: {
  workspace?: WorkspaceShell; entries: Entry[]; page: Location; mine?: number; onNavigate: () => void;
  onClose?: () => void; onReset: () => void; toggleRail?: () => void; rail?: boolean
}) {
  const { choice, choose } = useTheme()
  return <nav className="sidebar" aria-label="Main navigation">
    <div className="workspace-switch">
      <BrandLockup caption={workspace ? workspace.name : 'Demo · this browser only'} />
      {toggleRail && <button className="icon-button rail-toggle" type="button" onClick={toggleRail} aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'}>
        {rail ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
      </button>}
      {onClose && <button className="icon-button rail-toggle" type="button" onClick={onClose} aria-label="Close navigation"><X size={18} aria-hidden="true" /></button>}
    </div>
    <ul className="nav-tree" role="list">
      {entries.map((entry) => <li key={entry.to}><NavItem entry={entry} page={page} onNavigate={onNavigate} mine={mine} /></li>)}
    </ul>
    <div className="sidebar-foot">
      {workspace && <NavItem entry={settings} page={page} onNavigate={onNavigate} />}
      <NavItem entry={method} page={page} onNavigate={onNavigate} />
      <ChoiceMenu label="Theme" icon={<SunMoon size={18} aria-hidden="true" />} buttonClass="nav-item" value={choice} onChange={choose}
        options={themeChoices} buttonLabel={<><span className="nav-label">Theme</span><span className="nav-count">{themeChoices.find(({ value }) => value === choice)?.label}</span></>} />
      {!workspace && <button type="button" className="nav-item" onClick={onReset}><RotateCcw size={18} aria-hidden="true" /><span className="nav-label">Reset demo</span></button>}
      {onClose && workspace && <button type="button" className="nav-item" onClick={workspace.signOut} disabled={workspace.signingOut}>Sign out</button>}
    </div>
  </nav>
}

export function AppShell({ page, mine, notice, message, setMessage, onReset, panel, children, workspace, searchScope }: {
  page: Location; mine?: number; notice?: ReactNode; message: string; setMessage: (value: string) => void; onReset: (opener?: HTMLElement) => void; panel?: ReactNode; children: ReactNode; workspace?: WorkspaceShell; searchScope?: SearchScope
}) {
  const dismissMessage = useCallback(() => setMessage(''), [setMessage])
  const wide = useMediaQuery('(min-width: 1200px)')
  const desktop = useMediaQuery('(min-width: 900px)')
  const phone = !useMediaQuery('(min-width: 600px)')
  const [railPref, setRailPref] = useState(readRail)
  const rail = desktop && (railPref === 'rail' || (railPref !== 'expanded' && !wide))
  const [drawerOpen, setDrawerOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const top = [home, devices, findings, ...(!workspace?.readOnly ? [work] : [])]
  const more = workspace ? [organization, ...(workspace.admin ? [activity] : [])] : []
  const entries = [...top, ...more]
  const destinations = [...entries, ...(workspace ? [settings, { to: '/settings/account', label: 'Your account' }] : []),
    ...(workspace?.admin ? [{ to: '/settings/members', label: 'Members & invitations' }] : []), method]
  const current = [...entries, settings, method].find((entry) => isCurrent(entry, page))?.label ?? home.label

  useLayoutEffect(() => {
    const node = dialog.current
    if (drawerOpen && desktop) setDrawerOpen(false)
    if (drawerOpen && node && !node.open) node.showModal()
    return () => { if (node?.open) node.close() }
  }, [drawerOpen, desktop, phone])

  const toggleRail = () => {
    const next = rail ? 'expanded' : 'rail'
    setRailPref(next)
    try { localStorage.setItem(sidebarKey, next) } catch { /* Preference only. */ }
  }
  const close = () => { setDrawerOpen(false); requestAnimationFrame(() => menuButton.current?.focus()) }
  const navigate = () => {
    setDrawerOpen(false)
    requestAnimationFrame(() => {
      window.scrollTo(0, 0)
      document.querySelector<HTMLElement>('#main-content h1')?.focus()
    })
  }

  return <div className="app" data-workspace={workspace ? '' : undefined} data-rail={rail ? '' : undefined} data-phone={phone ? '' : undefined}>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault()
      const main = document.getElementById('main-content')
      main?.scrollIntoView({ block: 'start' })
      main?.focus({ preventScroll: true })
    }}>Skip to content</a>
    {desktop && <Navigation workspace={workspace} entries={entries} page={page} mine={mine} rail={rail} toggleRail={toggleRail} onNavigate={navigate} onReset={() => onReset()} />}
    {!desktop && drawerOpen && <dialog ref={dialog} className={phone ? 'drawer more-sheet' : 'drawer'} aria-label={phone ? 'More navigation' : 'Navigation'}
      onKeyDown={loopFocus} onCancel={(event) => { event.preventDefault(); close() }}
      onClick={(event) => { if (event.target === dialog.current) close() }}>
      <Navigation workspace={workspace} entries={phone ? more : entries} page={page} mine={mine}
        onClose={close} onNavigate={navigate} onReset={() => { setDrawerOpen(false); onReset(menuButton.current ?? undefined) }} />
    </dialog>}
    <div className="workarea" data-panel={panel && wide ? '' : undefined} data-panel-open={panel ? '' : undefined}>
      <header className="topbar">
        {!desktop && !phone && <button ref={menuButton} type="button" className="icon-button" aria-label="Open navigation" aria-expanded={drawerOpen}
          aria-haspopup="dialog" onClick={() => setDrawerOpen(true)}><Menu size={20} aria-hidden="true" /></button>}
        {phone && <BrandMark title={brand.name} />}
        {workspace?.switcher}
        <p className="topbar-crumbs">{!workspace && <span className="crumb-root">{brand.name} demo</span>}
          <ChevronRight className="crumb-root" size={14} aria-hidden="true" />
          <span>{current}</span></p>
        <div className="topbar-actions"><CommandSearch destinations={destinations} scope={searchScope} />{workspace ? workspace.actions : <span className="demo-tag"><CircleAlert size={14} aria-hidden="true" /> Fictional data</span>}</div>
      </header>
      <main className="content" id="main-content" tabIndex={-1}>
        {notice}
        {children}
        {!workspace && <footer className="app-footer">
          <p>Records stay in this browser. They are not shared with other people or devices.</p>
          <p>{brand.name} is v2 of {brand.origin}. <a className="text-link" href={import.meta.env.BASE_URL + '../'}>Open the capstone version</a></p>
        </footer>}
      </main>
      {panel}
    </div>
    {phone && <nav className="bottom-nav" aria-label="Primary navigation">
      {top.map((entry) => <NavItem key={entry.to} entry={entry} page={page} onNavigate={navigate} />)}
      <button ref={menuButton} type="button" className="nav-item" aria-expanded={drawerOpen} aria-haspopup="dialog"
        aria-current={[...more, settings, method].some((entry) => isCurrent(entry, page)) ? 'page' : undefined}
        onClick={() => setDrawerOpen(true)}><Ellipsis size={20} aria-hidden="true" /><span>More</span></button>
    </nav>}
    <Toast message={message} dismiss={dismissMessage} phone={phone} />
  </div>
}
