import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createContext, useContext, useEffect } from 'react'
import type { ReactNode } from 'react'
import type { DataSource } from '../data/DataSource'
import { ErrorBoundary } from './ErrorBoundary'

export const inventoryKeys = {
  all: ['inventory'] as const,
  assets: ['inventory', 'assets'] as const,
  findingHistory: (day: string) => ['inventory', 'finding-history', day] as const,
  followUps: ['inventory', 'follow-ups'] as const,
  members: ['inventory', 'members'] as const,
  health: ['inventory', 'health'] as const,
  capacity: ['inventory', 'capacity'] as const,
}

const DataSourceContext = createContext<DataSource | null>(null)

export function useDataSource() {
  const source = useContext(DataSourceContext)
  if (!source) throw new Error('useDataSource needs a DataSource provider.')
  return source
}

/**
 * The demo's data lives in this browser, so queries never go stale on their own and must not pause
 * when the device is offline. Changes from other tabs arrive through the data source's subscription.
 */
export function createDemoQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: Infinity, gcTime: Infinity, retry: false, networkMode: 'always',
        refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false, networkMode: 'always' },
    },
  })
}

export function Providers({ source, client, children }: { source: DataSource; client: QueryClient; children: ReactNode }) {
  useEffect(() => source.subscribe?.(() => void client.invalidateQueries({ queryKey: inventoryKeys.all })), [source, client])
  return <ErrorBoundary>
    <QueryClientProvider client={client}>
      <DataSourceContext.Provider value={source}>{children}</DataSourceContext.Provider>
    </QueryClientProvider>
  </ErrorBoundary>
}
