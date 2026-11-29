import type { ReactNode } from 'react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, useLocation, useNavigate } from 'react-router'
import { QueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { ChevronDown, UserRound } from 'lucide-react'
import { LoadingPage } from '../../ui/SharedStates'
import { ActionMenu, ChoiceMenu } from '../../ui/Menu'
import { ConfirmDialog } from '../../ui/Modal'
import { WorkspaceSettings } from '../../features/settings/WorkspaceSettings'
import { roleLabels } from '../../domain/followUps'
import { createWorkspaceClient, workspaceConfig } from '../../data/supabase/client'
import type { WorkspaceClient } from '../../data/supabase/client'
import { listOrganizations, WorkspaceDataSource } from '../../data/supabase/WorkspaceDataSource'
import type { Organization } from '../../data/supabase/WorkspaceDataSource'
import { DataError } from '../../data/DataSource'
import { AuthLayout, ForgotPassword, InviteScreen, MailCallback, SignIn } from '../../features/auth/WorkspaceAuth'
import { GlobalSignOut } from '../../features/auth/GlobalSignOut'
import { revokeWorkspaceSessions, sessionIdentity, withWorkspaceSessionChange } from '../../data/supabase/workspaceSessions'
import { TeamPage } from '../../features/team/TeamPage'
import { AuditPage } from '../../features/audit/AuditPage'
import { DeviceWork, NewWorkLink, ReturnWorkLink, WorkOverview } from '../../features/it-work/WorkLinks'
import { AppStateProvider } from '../AppState'
import { inventoryKeys, Providers } from '../providers'
import { AppRoutes } from '../routes'
import { hasWorkspaceDraft } from './workspaceDrafts'

const OrganizationMap = lazy(async () => ({ default: (await import('../../features/organization-map/OrganizationMapPage')).OrganizationMapPage }))
const WorkPage = lazy(async () => ({ default: (await import('../../features/it-work/WorkPage')).WorkPage }))

/** Marker the bundle check looks for. It must never appear in the demo build. */
export const workspaceBuildMarker = 'asd-workspace-build'

export function start(root: HTMLElement) {
  root.dataset.build = workspaceBuildMarker
  const config = workspaceConfig()
  const path = window.location.pathname
  const token = window.takeWorkspaceMailToken?.() ?? ''
  if (config) {
    try { sessionStorage.removeItem('wardbook-pending-invitation') } catch { /* Retired invitation storage from earlier clients. */ }
  }
  const client = config ? createWorkspaceClient(config) : null
  createRoot(root).render(<BrowserRouter useTransitions={false}>
    {client ? <WorkspaceApp client={client} tokenPath={path} token={token} /> : <SignIn client={null} />}
  </BrowserRouter>)
}

function WorkspaceApp({ client, tokenPath, token }: { client: WorkspaceClient; tokenPath: string; token: string }) {
  const [session, setSession] = useState<Session | null | undefined>()
  const [inviteToken, setInviteToken] = useState(tokenPath === '/invite' ? token : '')
  const [preferred, setPreferred] = useState<{ user: string; org: string }>()
  const [error, setError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [globallySignedOut, setGloballySignedOut] = useState(false)
  const pendingSignOut = useRef(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    // Keep the callback synchronous. GoTrue sends this event while updating its session.
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) setPreferred(undefined)
      else setGloballySignedOut(false)
    })
    return () => subscription.unsubscribe()
  }, [client])

  async function signOut(stay = false) {
    if (signingOut) return
    setSigningOut(true)
    setGloballySignedOut(false)
    setError('')
    try {
      const expected = sessionIdentity(session)
      const cleared = await withWorkspaceSessionChange(async () => {
        const { data } = await client.auth.getSession()
        if (data.session && sessionIdentity(data.session) !== expected) return false
        const { error } = await client.auth.signOut({ scope: 'local' })
        if (error) throw error
        return true
      })
      // Auth may reveal sign-in before this request returns. Keep a recovery route opened in the meantime.
      if (cleared && !stay && window.location.pathname === location.pathname) navigate('/', { replace: true })
    } catch { setError('Could not sign out. Try again.') }
    finally { setSigningOut(false) }
  }

  async function signOutEverywhere() {
    if (pendingSignOut.current) return 'A sign-out request is already pending.'
    pendingSignOut.current = true
    try {
      const result = await revokeWorkspaceSessions(client, sessionIdentity(session))
      if (result === 'cleanup-failed') return 'Sign-out on all devices was confirmed. Use Sign out to clear this browser.'
      if (result === 'cleared') {
        setGloballySignedOut(true)
        if (window.location.pathname === location.pathname) navigate('/', { replace: true })
      }
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not confirm sign-out on all devices.'
    } finally { pendingSignOut.current = false }
  }

  if (location.pathname === '/auth/confirm' || location.pathname === '/auth/recover' || location.pathname === '/auth/setup') {
    const kind = location.pathname === '/auth/recover' ? 'recovery' : location.pathname === '/auth/setup' ? 'invite' : 'signup'
    return <MailCallback key={kind} client={client} token={tokenPath === location.pathname ? token : ''} kind={kind} />
  }
  if (session === undefined) return <AuthLayout><p role="status">Restoring session…</p></AuthLayout>
  if (location.pathname === '/invite') return <InviteScreen key={inviteToken} client={client} token={inviteToken} session={session}
    onAccepted={(org) => {
      if (session) {
        setPreferred({ user: session.user.id, org })
        try { sessionStorage.setItem(organizationPreference(session.user.id), org) } catch { /* Preference only. */ }
      }
      setInviteToken('')
    }}
    onSwitchAccount={() => signOut(true)} authError={error} />
  if (location.pathname === '/forgot') return <ForgotPassword client={client} />
  if (!session) return <SignIn client={client} error={error} passwordUpdated={location.state?.passwordUpdated === true}
    fromRecovery={location.state?.fromRecovery === true} globallySignedOut={globallySignedOut} />
  return <WorkspaceSession key={sessionIdentity(session) ?? session.user.id} client={client} user={session.user.id}
    preferred={preferred?.user === session.user.id ? preferred.org : undefined}
    signOut={() => signOut()} signOutEverywhere={signOutEverywhere} signingOut={signingOut} authError={error} onExpired={() => void signOut()} />
}

const organizationPreference = (user: string) => 'wardbook-active-organization:' + user

function WorkspaceSession({ client, user, preferred, signOut, signingOut, authError, onExpired, signOutEverywhere }: {
  client: WorkspaceClient; user: string; preferred?: string; signOut: () => void; signingOut: boolean; authError: string; onExpired: () => void
  signOutEverywhere: () => Promise<string | undefined>
}) {
  const [organizations, setOrganizations] = useState<Organization[]>()
  const [switchTarget, setSwitchTarget] = useState<string>()
  const selectionKey = organizationPreference(user)
  const [selection, setSelection] = useState(() => {
    if (preferred) return preferred
    try { return sessionStorage.getItem(selectionKey) ?? '' } catch { return '' }
  })
  const [error, setError] = useState('')
  const [revision, retry] = useState(0)
  const navigate = useNavigate()

  useEffect(() => {
    let pending: AbortController | undefined
    async function refresh() {
      if (pending) return
      const controller = new AbortController()
      pending = controller
      try {
        const organizations = await listOrganizations(client, user, controller.signal)
        if (!controller.signal.aborted) {
          setOrganizations(organizations)
          setError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setOrganizations(undefined)
          setError(error instanceof DataError && error.code === 'unauthenticated'
            ? 'Your session has expired. Sign out and sign in again.' : 'Workspace access could not be loaded. Try again.')
        }
      } finally { if (pending === controller) pending = undefined }
    }
    void refresh()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 8000)
    const focus = () => void refresh()
    window.addEventListener('focus', focus)
    return () => { pending?.abort(); clearInterval(timer); window.removeEventListener('focus', focus) }
  }, [client, user, revision])

  const selected = organizations?.find(({ id }) => id === selection) ?? (!selection ? organizations?.[0] : undefined)
  const target = organizations?.find(({ id }) => id === switchTarget)
  const choose = (id: string) => {
    try { sessionStorage.setItem(selectionKey, id) } catch { /* Preference only. */ }
    setSwitchTarget(undefined)
    navigate('/', { replace: true })
    setSelection(id)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.topbar .workspace-selector')?.focus())
  }
  const logout = <button className="button quiet compact" onClick={signOut} disabled={signingOut}>Sign out</button>
  const selector = <div className="workspace-switcher">
    <ChoiceMenu label={selected ? `Switch organization, current organization ${selected.name}` : 'Choose organization'}
      buttonClass="button secondary compact workspace-selector" value={selected?.id ?? ''}
      buttonLabel={<><span>{selected?.name ?? 'Choose organization'}</span><ChevronDown size={14} aria-hidden="true" /></>}
      options={organizations?.map(({ id, name }) => ({ value: id, label: name })) ?? []}
      onChange={(id) => {
        if (id === selected?.id) return
        if (selected && hasWorkspaceDraft()) setSwitchTarget(id)
        else choose(id)
      }} />
  </div>
  if (!selected) return <AuthLayout><div className="auth-form">
    <h1>{error ? 'Workspace unavailable' : !organizations ? 'Loading workspaces' :
      organizations.length && selection ? 'Workspace access changed' : 'No workspace access'}</h1>
    {error ? <><p role="alert">{error}</p><button className="button secondary" onClick={() => retry(revision + 1)}>Try again</button></> :
      organizations && (organizations.length ? selector : <p>Open an invitation link from an Admin to join an organization.</p>)}
    {authError && <p role="alert">{authError}</p>}
    {logout}
    <GlobalSignOut onConfirm={signOutEverywhere} />
  </div></AuthLayout>

  const refresh = () => retry((value) => value + 1)
  const leave = () => {
    setOrganizations((current) => current?.filter(({ id }) => id !== selected.id))
    try { sessionStorage.removeItem(selectionKey) } catch { /* Preference only. */ }
    setSelection('')
    refresh()
    navigate('/', { replace: true })
  }
  return <><OrganizationScope key={selected.id + ':' + selected.role} client={client}
    organization={selected} user={user} onExpired={onExpired} canEditName={organizations?.some(({ role }) => role !== 'viewer') ?? false} refresh={refresh} leave={leave} signOut={signOut} signingOut={signingOut}
    signOutEverywhere={signOutEverywhere}
    switcher={selector} actions={<><span className="workspace-role" title={selected.role === 'viewer' ? 'Read-only access' : undefined}>{roleLabels[selected.role]}</span>
      <div className="account-menu"><ActionMenu label="Account" icon={<UserRound size={16} aria-hidden="true" />} buttonClass="button quiet account-trigger" items={[
        { label: 'Your account', onSelect: () => navigate('/settings/account') },
        ...(selected.role === 'admin' ? [{ label: 'Manage members', onSelect: () => navigate('/settings/members') }] : []),
        { label: 'Sign out', onSelect: signOut, disabled: signingOut },
      ]} /></div>
      {authError && <span className="field-error" role="alert">{authError}</span>}</>} />
    {target && <ConfirmDialog title="Discard edits and switch organization?"
      description={`Unsaved changes in ${selected.name} will be discarded when you switch to ${target.name}.`}
      action="Discard and switch" onClose={() => setSwitchTarget(undefined)} onConfirm={() => choose(target.id)} />}
  </>
}

function OrganizationScope({ client, organization, user, switcher, actions, onExpired, canEditName, refresh, leave, signOut, signingOut, signOutEverywhere }: {
  client: WorkspaceClient; organization: Organization; user: string; switcher: ReactNode; actions: ReactNode; onExpired: () => void; canEditName: boolean; refresh: () => void; leave: () => void; signOut: () => void; signingOut: boolean
  signOutEverywhere: () => Promise<string | undefined>
}) {
  const [controller] = useState(() => new AbortController())
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0, refetchOnWindowFocus: true, networkMode: 'always' } },
  }))
  const source = useMemo(() => new WorkspaceDataSource(client, organization, controller.signal),
    [client, organization, controller])
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: inventoryKeys.all })
  }, [organization.review_window_days, queryClient])
  useEffect(() => () => { controller.abort(); queryClient.clear() }, [controller, queryClient])
  useEffect(() => queryClient.getQueryCache().subscribe((event) => {
    const error = event.query.state.error
    if (event.type === 'updated' && event.action.type === 'error' &&
      error instanceof DataError && error.code === 'unauthenticated' && !controller.signal.aborted) onExpired()
  }), [queryClient, onExpired, controller])
  return <Providers source={source} client={queryClient}><AppStateProvider>
    <AppRoutes workspace={{
      name: organization.name, role: organization.role, user, switcher, actions, signOut, signingOut,
      admin: organization.role === 'admin', readOnly: organization.role === 'viewer',
      settings: (section) => <WorkspaceSettings key={section} section={section} client={client} organization={organization} user={user}
        signal={controller.signal} canEditName={canEditName} refresh={refresh} leave={leave} signOut={signOut} signingOut={signingOut} signOutEverywhere={signOutEverywhere}
        team={<TeamPage client={client} organization={organization} user={user} signal={controller.signal} />} />,
      audit: <AuditPage source={source} />,
      map: <Suspense fallback={<LoadingPage title="Organization" label="Loading map…" />}>
        <OrganizationMap name={organization.name} limited={organization.role === 'viewer'} />
      </Suspense>,
      work: <Suspense fallback={<LoadingPage title="Work" label="Loading work…" />}>
        <WorkPage source={source} role={organization.role} user={user} />
      </Suspense>,
      workOverview: organization.role !== 'viewer' && <WorkOverview user={user} />,
      deviceWork: (asset, full) => ({
        work: <DeviceWork device={asset.id} fullRecord={!!full} />,
        newWork: <NewWorkLink device={asset.id} type={asset.custody ? 'maintenance' : 'setup'} />,
        returnWork: <ReturnWorkLink device={asset.id} />,
      }),
    }} />
  </AppStateProvider></Providers>
}
