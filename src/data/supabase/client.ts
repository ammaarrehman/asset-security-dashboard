import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient, navigatorLock } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { parseWorkspaceConfig } from './config'

export const workspaceSessionKey = 'wardbook-workspace-session'

export function workspaceAuthLock<T>(name: string, timeout: number, action: () => Promise<T>) {
  // An SDK timeout must never steal a lock from another tab's session mutation.
  return navigatorLock(name, timeout > 0 ? -1 : timeout, action)
}

export function workspaceConfig() {
  const config = parseWorkspaceConfig(import.meta.env.WORKSPACE_TARGET, import.meta.env.VITE_WORKSPACE_API_URL,
    import.meta.env.VITE_WORKSPACE_PUBLISHABLE_KEY)
  return config?.origin === window.location.origin ? config : null
}

export function createWorkspaceClient(config: NonNullable<ReturnType<typeof workspaceConfig>>, persistent = true): WorkspaceClient {
  return createClient<Database, 'public'>(config.url, config.key, {
    auth: {
      flowType: 'pkce', detectSessionInUrl: false, persistSession: persistent, autoRefreshToken: persistent,
      storageKey: persistent ? workspaceSessionKey : 'wardbook-workspace-email',
      lock: persistent && globalThis.navigator?.locks ? workspaceAuthLock : undefined,
    },
  })
}
export type WorkspaceClient = SupabaseClient<Database, 'public'>
