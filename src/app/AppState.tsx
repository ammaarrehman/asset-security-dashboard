import type { FindingHistory } from '../domain/findingHistory'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router'
import type { Location } from 'react-router'
import type { SourceHealth } from '../data/DataSource'
import { dateKey } from '../domain/assets'
import type { Asset } from '../domain/assets'
import { exportCsv } from '../domain/csv'
import type { FollowUp, Member } from '../domain/followUps'
import { isFindingWork } from '../domain/itWork'
import type { WorkTicket } from '../domain/itWork'
import type { AssetView } from '../domain/insights'
import { classifyStatus, getFindings } from '../domain/security'
import type { Category } from '../domain/security'
import { inventoryKeys, useDataSource } from './providers'

export type PageDialog = 'add' | 'import' | 'reset'
type BackgroundState = { background?: Location; finding?: Category; fullRecord?: boolean; legacyPeek?: boolean; order?: string[]; returnFromSearch?: boolean }

type AppState = {
  assets: Asset[]
  followUps: FollowUp[]
  workTickets?: WorkTicket[]
  findingHistory: FindingHistory[]
  members: readonly Member[]
  rows: AssetView[]
  health: SourceHealth
  loading: boolean
  loadError?: Error
  reload: () => void
  today: string
  message: string
  setMessage: (message: string) => void
  /** Location of the page under any open device dialog. */
  pageLocation: Location
  deviceId: string | undefined
  devicePeek: boolean
  deviceOrder?: string[]
  selectedFinding?: Category
  returnFromSearch?: boolean
  dialog: PageDialog | null
  openDialog: (dialog: PageDialog, opener?: HTMLElement) => void
  closeDialog: (restoreFocus?: boolean) => void
  openDevice: (id: string, opener?: HTMLElement, finding?: Category, order?: string[]) => void
  openDevicePage: (id: string, opener?: HTMLElement, finding?: Category, order?: string[]) => void
  openReturn: (id: string, opener?: HTMLElement) => void
  stepDevice: (id: string) => void
  closeDevice: (restoreFocus?: boolean) => void
  /** Runs a change and refreshes the records. Resolves to an error message, or undefined on success. */
  perform: (change: () => Promise<unknown>) => Promise<string | undefined>
  downloadInventory: () => void
  focusHeading: () => void
}

const AppStateContext = createContext<AppState | null>(null)

export function useAppState() {
  const state = useContext(AppStateContext)
  if (!state) throw new Error('useAppState needs AppStateProvider.')
  return state
}

export const devicePath = '/devices/:assetId'

export function useToday() {
  const [today, setToday] = useState(() => dateKey())
  useEffect(() => {
    const refresh = () => setToday(dateKey())
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return today
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const source = useDataSource()
  const client = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()
  const today = useToday()
  const assetsQuery = useQuery({ queryKey: inventoryKeys.assets, queryFn: () => source.listAssets() })
  const healthQuery = useQuery({ queryKey: inventoryKeys.health, queryFn: () => source.health() })
  const findingHistoryQuery = useQuery({ queryKey: inventoryKeys.findingHistory(today), queryFn: () => source.listFindingHistory(), gcTime: 0 })
  const followUpsQuery = useQuery({
    queryKey: inventoryKeys.followUps,
    queryFn: (): Promise<(FollowUp | WorkTicket)[]> => import.meta.env.VITE_APP_MODE === 'workspace' && source.listWork
      ? source.listWork() : source.listFollowUps(),
  })
  const followUps = useMemo(() => import.meta.env.VITE_APP_MODE === 'workspace'
    ? followUpsQuery.data?.filter(isFindingWork) ?? [] : (followUpsQuery.data ?? []) as FollowUp[], [followUpsQuery.data])
  const membersQuery = useQuery({ queryKey: inventoryKeys.members, queryFn: () => source.listMembers() })
  const [message, setMessage] = useState('')
  const [dialog, setDialog] = useState<PageDialog | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const restoreAfterDevice = useRef(true)

  const { background, finding: selectedFinding, fullRecord, legacyPeek, order: deviceOrder, returnFromSearch } = (location.state as BackgroundState | null) ?? {}
  const devicePeek = (!!background || !!legacyPeek) && !fullRecord
  const pageLocation = devicePeek ? background ?? { ...location, pathname: '/devices' } : location
  const deviceId = matchPath(devicePath, location.pathname)?.params.assetId
  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data])
  const rows = useMemo(() => assets.map((asset) => {
    const findings = getFindings(asset, today, source.reviewWindow)
    return { asset, findings, status: classifyStatus(findings) }
  }), [assets, today, source.reviewWindow])

  const focusHeading = useCallback(() => {
    document.querySelector<HTMLElement>('#main-content h1')?.focus()
  }, [])

  const restore = useCallback((toTrigger: boolean) => {
    requestAnimationFrame(() => {
      const opener = trigger.current
      const restored = opener?.isConnected ? opener : opener?.id ? document.getElementById(opener.id) : null
      if (toTrigger && restored) restored.focus()
      else focusHeading()
    })
  }, [focusHeading])

  // The device dialog closes by navigation (close button, Escape, or the browser's Back button).
  // Focus returns after the dialog has left the page, because an open modal makes the page inert.
  const previousDevice = useRef(deviceId)
  useEffect(() => {
    if (previousDevice.current && !deviceId) restore(restoreAfterDevice.current)
    previousDevice.current = deviceId
    restoreAfterDevice.current = true
  }, [deviceId, restore])

  const rememberTrigger = () => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  const value: AppState = {
    assets, rows, findingHistory: findingHistoryQuery.data ?? [], followUps,
    ...(import.meta.env.VITE_APP_MODE === 'workspace'
      ? { workTickets: followUpsQuery.data?.filter((task): task is WorkTicket => 'workCategory' in task) } : {}),
    members: membersQuery.data ?? [], today, message, setMessage, pageLocation, deviceId, devicePeek, deviceOrder, selectedFinding, returnFromSearch, dialog,
    health: healthQuery.data ?? { storage: 'ok' },
    loading: [assetsQuery, findingHistoryQuery, followUpsQuery, membersQuery].some((query) => query.isPending),
    loadError: [assetsQuery, findingHistoryQuery, followUpsQuery, membersQuery].find((query) => query.error)?.error ?? undefined,
    reload: () => { void client.invalidateQueries({ queryKey: inventoryKeys.all }) },
    openDialog: (next, opener) => {
      setMessage('')
      if (opener) trigger.current = opener
      else rememberTrigger()
      setDialog(next)
    },
    closeDialog: (restoreFocus = true) => {
      setDialog(null)
      restore(restoreFocus)
    },
    openDevice: (id, opener, finding, order) => {
      setMessage('')
      if (opener) trigger.current = opener
      else if (import.meta.env.VITE_APP_MODE !== 'workspace' || !dialog) rememberTrigger()
      if (import.meta.env.VITE_APP_MODE === 'workspace') setDialog(null)
      navigate(`/devices/${encodeURIComponent(id)}`, { state: { background: pageLocation, finding, order } })
    },
    openDevicePage: (id, opener, finding, order) => {
      const alreadyOpen = deviceId === id
      if (!alreadyOpen && opener) trigger.current = opener
      navigate({ pathname: `/devices/${encodeURIComponent(id)}`, search: alreadyOpen && !background ? location.search : undefined }, {
        replace: alreadyOpen,
        state: { background: alreadyOpen ? background : location, finding: alreadyOpen ? selectedFinding : finding, order: alreadyOpen ? deviceOrder : order, fullRecord: true },
      })
    },
    openReturn: (id, opener) => {
      if (opener) trigger.current = opener
      navigate(`/devices/${encodeURIComponent(id)}?section=custody`, {
        state: { background: pageLocation, fullRecord: true, returnFromSearch: true },
      })
    },
    stepDevice: (id) => {
      const search = new URLSearchParams(location.search)
      search.delete('section')
      navigate({ pathname: `/devices/${encodeURIComponent(id)}`, search: search.toString() }, {
        replace: true, state: { background, order: deviceOrder, fullRecord: true },
      })
    },
    closeDevice: (restoreFocus = true) => {
      restoreAfterDevice.current = restoreFocus
      if (background) navigate(-1)
      else {
        const search = new URLSearchParams(location.search)
        search.delete('section')
        navigate({ pathname: '/devices', search: search.toString() }, { replace: true })
      }
    },
    perform: async (change) => {
      try {
        await change()
        return undefined
      } catch (error) {
        return error instanceof Error ? error.message : 'The inventory could not be updated.'
      } finally {
        await client.invalidateQueries({ queryKey: inventoryKeys.all })
      }
    },
    downloadInventory: () => {
      const csv = new Blob([exportCsv(assets, import.meta.env.VITE_APP_MODE === 'workspace')], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(csv)
      const link = document.createElement('a')
      link.href = url
      link.download = `asset-inventory-${today}.csv`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage(`Exported ${assets.length} ${assets.length === 1 ? 'device' : 'devices'}.`)
    },
    focusHeading,
  }

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}
