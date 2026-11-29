import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { dateKey } from '../../domain/assets'
import { LocalDataSource, withDemoStorageLock } from '../../data/local/LocalDataSource'
import { AppStateProvider } from '../AppState'
import { createDemoQueryClient, inventoryKeys, Providers } from '../providers'
import { AppRoutes } from '../routes'

/** The public demo: records in this browser, hash URLs so GitHub Pages needs no server rewrites. */
export async function start(root: HTMLElement) {
  const source = await withDemoStorageLock(() => new LocalDataSource())
  const client = createDemoQueryClient()
  // Local records are available synchronously; seed the cache so the first render is complete.
  const { assets, followUps, findingHistory, health } = source.snapshot()
  client.setQueryData(inventoryKeys.assets, assets)
  client.setQueryData(inventoryKeys.health, health)
  client.setQueryData(inventoryKeys.followUps, followUps)
  client.setQueryData(inventoryKeys.findingHistory(dateKey()), findingHistory)
  client.setQueryData(inventoryKeys.members, await source.listMembers())
  createRoot(root).render(<StrictMode>
    <Providers source={source} client={client}>
      {/* Synchronous location updates: filters bound to the address must not lag behind typing. */}
      <HashRouter useTransitions={false}>
        <AppStateProvider><AppRoutes /></AppStateProvider>
      </HashRouter>
    </Providers>
  </StrictMode>)
}
