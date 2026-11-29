import { Plus, TriangleAlert } from 'lucide-react'
import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { FollowUpsPage, taskFilters } from '../features/followups/FollowUpsPage'
import { categories, reviewFilters } from '../domain/security'
import { custodyLabels, mayRecordReturn } from '../domain/deviceCustody'
import type { Category } from '../domain/security'
import { CsvImport } from '../features/assets/CsvImport'
import { AssetForm } from '../features/assets/AssetForm'
import { DevicePanel } from '../features/assets/DevicePanel'
import type { FindingFilters } from '../features/findings/FindingsPage'
import { historyStates } from '../domain/findingHistory'
import type { InventoryFilters, StatusFilter } from '../features/inventory/InventoryPage'
import { ConfirmDialog, Modal } from '../ui/Modal'
import { LoadingPage, LoadFailure } from '../ui/SharedStates'
import { useMediaQuery } from '../ui/useMediaQuery'
import { inventoryKeys, useDataSource } from './providers'
import { useAppState } from './AppState'
import type { WorkspaceRole } from '../domain/followUps'
import { deviceTypes } from '../domain/assets'
import type { Asset } from '../domain/assets'
import type { ReactNode } from 'react'
import type { WorkspaceShell } from './shell/AppShell'
import { AppShell } from './shell/AppShell'
import { legacyDestination } from './legacyRoutes'
import { useQuery } from '@tanstack/react-query'
import { inWorkView } from '../domain/itWork'

const InventoryPage = lazy(async () => ({ default: (await import('../features/inventory/InventoryPage')).InventoryPage }))
const FindingsPage = lazy(async () => ({ default: (await import('../features/findings/FindingsPage')).FindingsPage }))
const DeviceTimeline = lazy(async () => ({ default: (await import('../features/assets/DeviceTimeline')).DeviceTimeline }))
const ArchivedRecord = lazy(async () => ({ default: (await import('../features/assets/ArchivedRecord')).ArchivedRecord }))
const HomePage = lazy(async () => ({ default: (await import('../features/home/HomePage')).HomePage }))
const MethodPage = lazy(async () => ({ default: (await import('../features/method/MethodPage')).MethodPage }))

const statusFilters = ['all', 'healthy', 'attention', 'unknown'] as const
const readStatus = (value: string | null): StatusFilter => statusFilters.find((status) => status === value) ?? 'all'
const readCategory = (value: string | null): Category | 'all' => categories.find(({ key }) => key === value)?.key ?? 'all'

export type WorkspaceRoutes = WorkspaceShell & {
  role: WorkspaceRole
  user: string
  settings: (section: 'account' | 'organization' | 'members') => ReactNode
  audit: ReactNode
  map: ReactNode
  work: ReactNode
  workOverview: ReactNode
  deviceWork: (asset: Asset, full?: boolean) => { work: ReactNode; newWork: ReactNode; returnWork: ReactNode }
}
const WorkspaceContext = createContext<WorkspaceRoutes | undefined>(undefined)
const useWorkspace = () => useContext(WorkspaceContext)

/** Page routes render against the page location, so an open device keeps its page beside or behind it. */
export function AppRoutes({ workspace }: { workspace?: WorkspaceRoutes } = {}) {
  const { pageLocation } = useAppState()
  const location = useLocation()
  const redirect = legacyDestination(location.pathname, location.search, location.hash)
  if (redirect) {
    const legacyPeek = /^\/inventory\/[^/]+\/?$/.test(location.pathname) && !location.state
    return <Navigate to={redirect} state={legacyPeek ? { legacyPeek } : location.state} replace />
  }
  return <WorkspaceContext.Provider value={workspace}>
    <Routes location={pageLocation}>
      <Route element={<Shell />}>
        <Route index element={<HomeRoute />} />
        <Route path="devices" element={<InventoryRoute />} />
        <Route path="devices/:assetId" element={<DeviceRecordRoute />} />
        <Route path="findings" element={<FindingsRoute />} />
        <Route path="work" element={workspace
          ? workspace.readOnly ? <Navigate to="/" replace /> : workspace.work : <FollowUpsRoute />} />
        {workspace && <Route path="organization" element={workspace.map} />}
        {workspace && <Route path="settings" element={<Navigate to={workspace.admin ? '/settings/organization' : '/settings/account'} replace />} />}
        {workspace && <Route path="settings/account" element={workspace.settings('account')} />}
        {workspace?.admin && <Route path="settings/organization" element={workspace.settings('organization')} />}
        {workspace?.admin && <Route path="settings/members" element={workspace.settings('members')} />}
        {workspace?.admin && <Route path="activity" element={workspace.audit} />}
        <Route path="method" element={<MethodRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    <PageDialogs />
  </WorkspaceContext.Provider>
}

function Shell() {
  const { workTickets, today, health, loading, loadError, reload, message, setMessage, pageLocation, openDialog, focusHeading, deviceId, devicePeek } = useAppState()
  const workspace = useWorkspace()
  const pagePath = pageLocation.pathname

  // Moving to another page: start at the top, clear the last message, and announce the new heading.
  const previousPath = useRef(pagePath)
  useEffect(() => {
    if (previousPath.current === pagePath) return
    previousPath.current = pagePath
    setMessage('')
    requestAnimationFrame(() => {
      window.scrollTo(0, 0)
      focusHeading()
    })
  }, [pagePath, setMessage, focusHeading])

  const notice = health.storage !== 'ok' && <div className="notice" role="alert"><TriangleAlert size={18} aria-hidden="true" />
    <p>{health.storage === 'invalid' ? 'Saved records could not be read. They are kept unchanged until you confirm a demo reset.' :
      'Browser storage is unavailable or full.'} Changes last only for this visit. Export device records before closing or reloading if you want to keep them.</p>
  </div>

  const waiting = workspace && (loading || loadError)
  const mine = workspace && !workspace.readOnly ? workTickets?.filter((ticket) => inWorkView(ticket, 'mine', workspace.user, today)).length : undefined
  return <AppShell workspace={workspace} searchScope={workspace} mine={mine} page={pageLocation} notice={notice} message={message} setMessage={setMessage} onReset={(opener) => openDialog('reset', opener)}
    panel={deviceId && devicePeek && !waiting ? <DevicePanelRoute key={deviceId} id={deviceId} /> : undefined}>
    {loadError && workspace ? <LoadFailure title="Workspace unavailable"
      message="The workspace records could not be loaded." retry={reload} /> : waiting ?
      <LoadingPage title="Loading workspace" label="Loading devices, findings and available work…" /> : <Outlet />}
  </AppShell>
}

function HomeRoute() {
  const { rows, followUps, members, findingHistory, today, openDevice, openDialog } = useAppState()
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const source = useDataSource()
  const canAdd = !workspace || workspace.admin
  const onAdd = canAdd ? () => openDialog('add') : undefined
  return <div className="page page-home">
    <div className="page-header home-header">
      <h1 tabIndex={-1}>Home</h1>
      {onAdd && rows.length > 0 && <button type="button" className="button primary" onClick={onAdd}><Plus size={16} aria-hidden="true" /> Add device</button>}
    </div>
    <Suspense fallback={<p className="home-placeholder muted" role="status">Loading Home…</p>}>
      <HomePage role={workspace?.role} user={workspace?.user} work={workspace?.workOverview}
        reviewWindow={source.reviewWindow} rows={rows} tasks={followUps} members={members} history={findingHistory} today={today}
        onSelect={openDevice} onAdd={onAdd} onImport={canAdd ? () => openDialog('import') : undefined}
        onInventory={(status, mine) => {
          const params = new URLSearchParams()
          if (status === 'attention' || status === 'unknown') params.set('view', status === 'attention' ? 'gaps' : 'verify')
          if (status === 'healthy') params.set('status', status)
          if (mine && workspace) params.set('assignee', 'me')
          navigate(params.size ? `/devices?${params}` : '/devices')
        }}
        onReview={(filter) => navigate(`/devices?review=${filter}`)}
        onTasks={workspace ? undefined : (filter) => navigate(filter ? `/work?status=${filter}` : '/work')} />
    </Suspense>
  </div>
}

function InventoryRoute() {
  const { rows, members, openDevice, openDevicePage, openDialog, downloadInventory, deviceId, today, workTickets } = useAppState()
  const workspaceContext = useWorkspace()
  const workspace = import.meta.env.VITE_APP_MODE === 'workspace' ? workspaceContext : undefined
  const [params, setParams] = useSearchParams()
  const archived = !!workspace && params.get('view') === 'archived'
  const archives = useArchivedDevices(archived)
  // One navigation per change: the updater sees the parameters as of this render, so two calls in
  // one event would overwrite each other.
  const setFilters = (patch: Partial<InventoryFilters>) => {
    const next = new URLSearchParams(params)
    const apply = (key: string, value: string | undefined) => {
      if (value === undefined) return
      if (!value || (key !== 'q' && value === 'all')) next.delete(key)
      else next.set(key, value)
    }
    if (patch.archived === false && next.get('view') === 'archived') next.delete('view')
    if (patch.status !== undefined) {
      const view = patch.status === 'attention' ? 'gaps' : patch.status === 'unknown' ? 'verify' : ''
      apply('view', view)
      apply('status', view ? '' : patch.status)
    }
    if (patch.archived) {
      next.set('view', 'archived')
      next.delete('status')
    }
    apply('page', patch.page === undefined ? undefined : patch.page > 0 ? String(patch.page + 1) : '')
    apply('type', patch.type)
    if (patch.team !== undefined) {
      if (patch.team) next.set('team', patch.team)
      else next.delete('team')
    }
    apply('finding', patch.finding)
    apply('q', patch.query)
    apply('review', patch.review)
    apply('sort', patch.sort)
    apply('assignee', patch.assignee)
    apply('custody', patch.custody)
    setParams(next, { replace: patch.query !== undefined && Object.keys(patch).every((key) => key === 'page' || key === 'query') })
  }
  const review = reviewFilters.find((filter) => filter === params.get('review')) ?? 'all'
  const source = useDataSource()
  const canAdd = !workspace || workspace.admin
  const sort = params.get('sort')
  const assignee = params.get('assignee')
  const assignment = workspace && !workspace.readOnly ? { user: workspace.user, members } : undefined
  const filters: InventoryFilters = {
    status: params.get('view') === 'gaps' ? 'attention' : params.get('view') === 'verify' ? 'unknown' : readStatus(params.get('status')),
    archived, page: Math.max(0, Math.min(50, Number.parseInt(params.get('page') ?? '', 10) || 1) - 1),
    type: deviceTypes.find((value) => value === params.get('type')) ?? 'all',
    team: workspace?.readOnly ? '' : params.get('team') ?? '',
    finding: readCategory(params.get('finding')),
    review, query: params.get('q') ?? '',
    sort: sort === 'name' || sort === 'review' ? sort : 'all',
    assignee: assignment && assignee && (assignee === 'me' || assignee === 'unassigned' || members.some(({ id }) => id === assignee)) ? assignee : 'all',
    custody: (import.meta.env.VITE_APP_MODE === 'workspace' && (['outstanding', 'return_requested', 'returned', 'unrecorded'] as const)
      .find((value) => value === params.get('custody'))) || 'all',
  }
  return <Suspense fallback={<LoadingPage title="Devices" label="Loading devices…" />}><InventoryPage workspace={!!workspace} limited={workspace?.readOnly} reviewWindow={source.reviewWindow} rows={rows} filters={filters} assignment={assignment} today={today} selectedId={deviceId} tickets={workspace?.readOnly ? undefined : workTickets}
    archives={workspace ? { data: archives.data, loading: archives.isLoading, error: archives.isError, retry: () => void archives.refetch() } : undefined}
    onOpenPage={(id, trigger, order) => openDevicePage(id, trigger, undefined, order)}
    onFilters={setFilters}
    onAdd={canAdd ? () => openDialog('add') : undefined} onImport={canAdd ? () => openDialog('import') : undefined} onExport={workspace?.readOnly ? undefined : downloadInventory} onSelect={(id, trigger, order) => openDevice(id, trigger, undefined, order)} /></Suspense>
}

function FindingsRoute() {
  const { rows, followUps, findingHistory, today, openDevice, openDevicePage, deviceId, selectedFinding, members, workTickets } = useAppState()
  const [params, setParams] = useSearchParams()
  const workspace = useWorkspace()
  const source = useDataSource()
  const read = <T extends string,>(key: string, values: readonly T[], fallback: T) =>
    values.find((value) => value === params.get(key)) ?? fallback
  const defaults = { category: 'all', state: 'active', sort: 'priority', recent: 'any', work: 'any', q: '' } as const
  const filters: FindingFilters = {
    category: readCategory(params.get('category')),
    state: read('state', ['all', 'active', ...historyStates, ...(workspace ? ['archived' as const] : [])], 'active'),
    sort: read('sort', ['priority', 'changed', 'recorded'], 'priority'),
    recent: read('recent', ['any', '7', '30'], 'any'),
    work: workspace && !workspace.readOnly ? read('work', ['any', 'ticket', 'none'], 'any') : 'any',
    q: params.get('q') ?? '',
  }
  return <Suspense fallback={<LoadingPage title="Findings" label="Loading findings…" />}><FindingsPage workspace={!!workspace} limited={workspace?.readOnly} rows={rows} tasks={followUps} history={findingHistory} today={today} filters={filters} onSelect={openDevice} onOpenPage={openDevicePage} members={members} workTickets={workspace?.readOnly ? undefined : workTickets} reviewWindow={source.reviewWindow}
    selectedId={deviceId} selectedFinding={selectedFinding}
    onFilter={(patch) => {
      const next = new URLSearchParams(params)
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === defaults[key as keyof FindingFilters]) next.delete(key)
        else next.set(key, value)
      }
      setParams(next, { replace: Object.keys(patch).length === 1 && patch.q !== undefined })
    }} /></Suspense>
}

function FollowUpsRoute() {
  const { rows, followUps, members, today, openDevice, perform, setMessage } = useAppState()
  const source = useDataSource()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const filter = taskFilters.find((value) => value === params.get('status')) ?? 'all'
  return <FollowUpsPage rows={rows} tasks={followUps} members={members} today={today} filter={filter}
    onFilter={(value) => setParams(value === 'all' ? {} : { status: value })} onDevice={openDevice}
    onFindings={() => navigate('/findings')} onSave={async (task, fields) => {
      const error = await perform(() => source.updateFollowUp(task.id, task.version, fields))
      if (!error) setMessage('Follow-up updated.')
      return error
    }} />
}

function MethodRoute() {
  const { rows, openDevice } = useAppState()
  const navigate = useNavigate()
  const source = useDataSource()
  return <Suspense fallback={<h1 tabIndex={-1}>How findings work</h1>}>
    <MethodPage rows={rows} reviewWindow={source.reviewWindow} onSelect={openDevice} onFindings={(category) => navigate(`/findings?category=${category}`)} />
  </Suspense>
}

function DeviceRecordRoute() {
  const { assetId } = useParams()
  return assetId ? <DevicePanelRoute key={assetId} id={assetId} full /> : null
}

function useArchivedDevices(enabled: boolean) {
  const source = useDataSource()
  return useQuery({
    queryKey: [...inventoryKeys.all, 'archived-devices'],
    enabled: enabled && !!source.listArchivedDevices,
    queryFn: () => source.listArchivedDevices!(),
  })
}

function DevicePanelRoute({ id, full }: { id: string; full?: boolean }) {
  const { rows, followUps, findingHistory, selectedFinding, members, today, perform, closeDevice, openDevicePage, stepDevice, setMessage, pageLocation, workTickets, deviceOrder, returnFromSearch } = useAppState()
  const source = useDataSource()
  const workspace = useWorkspace()
  const location = useLocation()
  const docked = useMediaQuery('(min-width: 1200px)')
  // Set the moment a delete succeeds, so the panel leaves before the refreshed records arrive.
  const [deleted, setDeleted] = useState(false)
  const index = rows.findIndex(({ asset }) => asset.id === id)
  const row = rows[index]
  const archived = useArchivedDevices(!!full && !row && !!workspace && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))
  const retained = archived.data?.find((device) => device.id === id)
  const history = findingHistory.filter(({ assetId }) => id === assetId)
  const related = workTickets?.filter(({ assetId, archivedDevice }) => assetId === id || archivedDevice?.id === id) ?? []
  const timeline = (date?: { updatedAt?: string; archivedAt?: string }, custody = false) =>
    <Suspense fallback={<p role="status">Loading history…</p>}>
      <DeviceTimeline id={id} history={history} tickets={related} members={members} canReadActors={!!workspace && !workspace.readOnly}
        admin={!!workspace?.admin} custody={custody} {...date} />
    </Suspense>
  if (deleted) return null

  if (retained) return <Suspense fallback={<h1 tabIndex={-1}>{retained.name}</h1>}>
    <ArchivedRecord device={retained} history={timeline(retained, !!workspace?.admin)} findings={history}
      showActor={!!workspace && !workspace.readOnly} work={!!related.length} onBack={() => closeDevice()} />
  </Suspense>
  if (!row && full) return <div className="page"><div className="page-header"><h1 tabIndex={-1}>{archived.isLoading ? 'Loading device' : 'Device unavailable'}</h1></div>
    {!archived.isLoading && <><p>{archived.isError ? 'The archived records could not be loaded.' : 'This device is not in the records you can access.'}</p>
      {archived.isError && <button type="button" className="button secondary" onClick={() => void archived.refetch()}>Try again</button>}
      <button type="button" className="button quiet" onClick={() => closeDevice(false)}>Back</button></>}
  </div>
  if (!row) return <ConfirmDialog title="Device not found" danger={false}
    description="This device is not in the inventory. It may have been deleted, here or in another tab." action="Close"
    onClose={() => closeDevice(false)} onConfirm={async () => { closeDevice(false); return undefined }} />

  const admin = !workspace || workspace.admin
  const worker = workspace?.role === 'worker'
  const manageRecord = worker && row.asset.assignedTo === workspace.user
  const byId = full && deviceOrder ? new Map(rows.map(({ asset }) => [asset.id, asset])) : undefined
  const sequence = byId && deviceOrder ? deviceOrder.map((device) => byId.get(device)).filter((item): item is Asset => !!item)
    : rows.map(({ asset }) => asset)
  const position = sequence.findIndex((asset) => asset.id === id)
  const changeCustody = import.meta.env.VITE_APP_MODE === 'workspace' && source.changeCustody?.bind(source)
  const startReturn = full && !!returnFromSearch && !!changeCustody && mayRecordReturn(row.asset, workspace)
  return <DevicePanel key={returnFromSearch ? location.key : id} startReturn={startReturn} fullRecord={full ? {
    navigation: { previous: position > 0 ? sequence[position - 1] : undefined, next: position >= 0 ? sequence[position + 1] : undefined, onStep: stepDevice },
    history: timeline(row.asset, !!row.asset.custody),
  } : undefined} onOpenPage={!full ? () => openDevicePage(id) : undefined} readOnly={workspace?.readOnly} workspace={workspace && { worker }}
    {...(import.meta.env.VITE_APP_MODE === 'workspace' && workspace && !workspace.readOnly ? workspace.deviceWork(row.asset, full) : {})}
    mapRecord={import.meta.env.VITE_APP_MODE === 'workspace' && pageLocation.pathname === '/organization'}
    canEdit={admin || manageRecord} canDelete={admin} canCreateTask={admin}
    custody={import.meta.env.VITE_APP_MODE === 'workspace' && workspace && changeCustody ? {
      canIssue: admin, canReturn: admin || !!manageRecord,
      loadHistory: workspace.readOnly ? undefined : source.custodyHistory?.bind(source),
      onSave: async (expected, change) => {
        const error = await perform(() => changeCustody(id, expected, change))
        if (!error) setMessage(custodyLabels[change.action] + '.')
        return error
      },
    } : undefined}
    canEditTask={(task) => admin || (worker && task.assignedTo === workspace.user)} row={row} docked={docked} today={today}
    selectedFinding={selectedFinding} history={history}
    tasks={followUps.filter(({ assetId }) => id === assetId)} members={members} onClose={() => closeDevice()}
    onSave={async (asset, version, assignedTo) => {
      const error = await perform(() => source.updateAsset(id, asset, version, assignedTo))
      if (!error) setMessage('Device updated.')
      return error
    }}
    onSaveTask={async (category, fields, task) => {
      const error = await perform(() => task
        ? source.updateFollowUp(task.id, task.version, fields)
        : source.createFollowUp({ ...fields, assetId: id, category }))
      if (!error) setMessage(task ? 'Follow-up updated.' : 'Follow-up added.')
      return error
    }}
    onDelete={async (version) => {
      const error = await perform(async () => {
        await source.deleteAsset(id, version)
        setDeleted(true)
      })
      if (!error) {
        closeDevice(false)
        setMessage(workspace ? 'Device archived.' : 'Device deleted.')
      }
      return error
    }} />
}

function PageDialogs() {
  const { dialog, closeDialog, perform, setMessage, today, rows, members, openDevice } = useAppState()
  const source = useDataSource()
  const workspace = useWorkspace()
  async function run(change: () => Promise<unknown>, feedback: string) {
    const error = await perform(change)
    if (!error) {
      closeDialog()
      setMessage(feedback)
    }
    return error
  }
  if (workspace && (!workspace.admin || dialog === 'reset')) return null
  if (dialog === 'add') return <Modal title="Add device" description={import.meta.env.VITE_APP_MODE === 'workspace' && workspace ?
    'Start with a device name and type. You can fill in the other details later.' :
    'Record what you know about this device. Leave unverified controls as Unknown.'} onClose={() => closeDialog()} wide>
    <AssetForm today={today} bodyClass="modal-body" footerClass="modal-footer" workspace={!!workspace}
      assignment={workspace ? { members: members.filter(({ role }) => role !== 'viewer') } : undefined}
      onSubmit={async (asset, assignedTo) => {
        if (import.meta.env.VITE_APP_MODE !== 'workspace' || !workspace) return run(() => source.createAsset(asset, assignedTo), 'Device added.')
        let createdId: string | undefined
        const error = await perform(async () => { createdId = (await source.createAsset(asset, assignedTo)).id })
        if (createdId) {
          openDevice(createdId)
          setMessage('Device added.')
        }
        return error
      }}
      footer={<><button className="button secondary" type="button" onClick={() => closeDialog()}>Cancel</button><button className="button primary" type="submit">Save device</button></>} />
  </Modal>
  if (dialog === 'reset') return <ConfirmDialog title="Reset the demo?"
    description="This replaces the demo inventory and follow-ups in this browser with the fictional samples. Export the device records first if you want to keep them."
    action="Reset demo data" onClose={() => closeDialog()}
    onConfirm={() => run(() => source.resetDemo?.() ?? Promise.resolve(), 'Demo records restored.')} />
  if (dialog === 'import') return <CsvImport today={today} count={rows.length} workspace={!!workspace} onClose={() => closeDialog()}
    onImport={(assets) => run(() => source.importAssets(assets), `Imported ${assets.length} ${assets.length === 1 ? 'device' : 'devices'}.`)} />
  return null
}
