import type { Session } from '@supabase/supabase-js'
import { workspaceAuthLock, workspaceSessionKey } from './client'
import type { WorkspaceClient } from './client'

/** Use the JWT session ID as well as the user ID. A new login by the same person is a different session. */
export function sessionIdentity(session: Session | null | undefined) {
  if (!session) return null
  try {
    const claims = JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof claims.session_id === 'string' && claims.session_id ? session.user.id + ':' + claims.session_id : null
  } catch { return null }
}

/** Group app-initiated checks and writes. The SDK lock still serializes each SDK call with refresh. */
export function withWorkspaceSessionChange<T>(action: () => Promise<T>): Promise<T> {
  return globalThis.navigator?.locks
    ? workspaceAuthLock(workspaceSessionKey + ':change', -1, action)
    : action()
}

export function signInToWorkspace(client: WorkspaceClient, email: string, password: string, captchaToken?: string) {
  const signIn = () => client.auth.signInWithPassword({ email, password, options: { captchaToken } })
  // In the pinned client, password sign-in does not take the SDK's session lock.
  return withWorkspaceSessionChange(() => globalThis.navigator?.locks
    ? workspaceAuthLock('lock:' + workspaceSessionKey, -1, signIn)
    : signIn())
}

export async function revokeWorkspaceSessions(client: WorkspaceClient, expected: string | null) {
  if (!globalThis.navigator?.locks) throw new Error('This browser cannot safely sign out on all devices. Current-device sign-out is available.')
  const failure = 'Could not confirm sign-out on all devices. Try again or sign out on this device.'
  try {
    const { data, error } = await client.auth.getSession()
    if (error || !expected || !data.session || sessionIdentity(data.session) !== expected) throw new Error(failure)
    // This SDK method uses the user's JWT at /logout and returns provider errors before local cleanup.
    const response = await client.auth.admin.signOut(data.session.access_token, 'global')
    if (response.error) throw response.error
  } catch {
    throw new Error(failure)
  }
  try {
    return await withWorkspaceSessionChange(async () => {
      const { data } = await client.auth.getSession()
      if (!data.session) {
        // A refresh may already have removed the revoked session. A retryable error can leave it stored.
        try {
          if (localStorage.getItem(workspaceSessionKey)) return 'cleanup-failed'
        } catch { return 'cleanup-failed' }
        return 'cleared'
      }
      if (sessionIdentity(data.session) !== expected) return 'changed'
      const cleanup = await client.auth.signOut({ scope: 'local' })
      // The pinned SDK clears storage and emits SIGNED_OUT before attempting the local HTTP logout.
      if (cleanup.error && localStorage.getItem(workspaceSessionKey)) return 'cleanup-failed'
      return 'cleared'
    })
  } catch { return 'cleanup-failed' }
}
