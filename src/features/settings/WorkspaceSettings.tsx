import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { NavLink } from 'react-router'
import { useAppState } from '../../app/AppState'
import { result } from '../../data/supabase/WorkspaceDataSource'
import type { Organization } from '../../data/supabase/WorkspaceDataSource'
import { createWorkspaceClient, workspaceConfig } from '../../data/supabase/client'
import type { WorkspaceClient } from '../../data/supabase/client'
import { ConfirmDialog } from '../../ui/Modal'
import { useAuthChallenge } from '../auth/TurnstileChallenge'
import { GlobalSignOut } from '../auth/GlobalSignOut'
import { withWorkspaceSessionChange } from '../../data/supabase/workspaceSessions'

export type SettingsSection = 'organization' | 'members' | 'account'

async function changePassword(client: WorkspaceClient, user: string, current: string, password: string, captchaToken?: string) {
  const config = workspaceConfig()
  const { data } = await client.auth.getSession()
  const email = data.session?.user.id === user ? data.session.user.email : undefined
  const message = 'Could not change the password. Check your current password and try again.'
  if (!config || !email) throw new Error(message)

  // Some GoTrue versions ignore current_password on updateUser. Verify explicitly
  // in a non-persistent client so the active workspace session is never replaced.
  const verifier = createWorkspaceClient(config, false)
  try {
    const verified = await verifier.auth.signInWithPassword({ email, password: current, options: { captchaToken } })
    if (verified.error || verified.data.user?.id !== user) throw new Error(message)
    await withWorkspaceSessionChange(async () => {
      const { data } = await client.auth.getSession()
      if (data.session?.user.id !== user) throw new Error(message)
      const { error } = await client.auth.updateUser({ password })
      if (error) throw new Error(message)
    })
  } finally {
    await verifier.auth.signOut({ scope: 'local' })
  }
}

export function WorkspaceSettings({ section, organization, user, client, signal, team, canEditName, refresh, leave, signOut, signingOut, signOutEverywhere }: {
  section: SettingsSection; organization: Organization; user: string; client: WorkspaceClient; signal: AbortSignal;
  team: ReactNode; canEditName: boolean; refresh: () => void; leave: () => void; signOut: () => void; signingOut: boolean
  signOutEverywhere: () => Promise<string | undefined>
}) {
  const { members, reload, setMessage } = useAppState()
  const challenge = useAuthChallenge()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const admin = organization.role === 'admin'
  const canLeave = organization.role !== 'viewer'
  const currentName = members.find(({ id }) => id === user)?.displayName ?? ''
  const lastAdmin = admin && members.filter(({ role }) => role === 'admin').length === 1
  const tabs = admin ? [['organization', 'Organization'], ['members', 'Members & invitations'], ['account', 'Your account']]
    : [['account', 'Your account']]

  async function save(event: FormEvent<HTMLFormElement>, change: (fields: FormData) => Promise<void>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setBusy(true)
    setError('')
    try {
      await change(fields)
      for (const field of fields.keys()) {
        const input = form.elements.namedItem(field)
        if (input instanceof HTMLInputElement && input.type !== 'password') input.defaultValue = String(fields.get(field))
      }
    }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not save the changes. Try again.') }
    finally { if (!signal.aborted) setBusy(false) }
  }

  return <div className="settings-page">
    <nav className="settings-tabs" aria-label="Settings sections">
      {tabs.map(([path, label]) => <NavLink key={path} to={'/settings/' + path}>{label}</NavLink>)}
    </nav>
    {section === 'members' ? team : <>
      <div className="page-header"><div><h1 tabIndex={-1}>{section === 'organization' ? 'Organization settings' : 'Your account'}</h1></div></div>
      {section === 'organization' ? <form className="settings-form" data-workspace-form aria-busy={busy} onSubmit={(event) => void save(event, async (fields) => {
        result(await client.rpc('update_organization', {
          p_org: organization.id,
          p_name: String(fields.get('name')).trim(),
          p_review_window: Number(fields.get('review')),
        }).abortSignal(signal))
        setMessage('Organization settings saved.')
        refresh()
      })}>
        <label className="field">Organization name<input className="input" name="name" required maxLength={100} defaultValue={organization.name} /></label>
        <label className="field">Review window in days<input className="input" name="review" type="number" required min={30} max={365} defaultValue={organization.review_window_days} /></label>
        <button className="button primary" disabled={busy}>Save organization</button>
      </form> : <>
        {canEditName && <section className="workspace-section">
          <h2>Profile</h2>
          <form className="settings-form" data-workspace-form aria-busy={busy} onSubmit={(event) => void save(event, async (fields) => {
            result(await client.rpc('update_display_name', { p_name: String(fields.get('name')).trim() }).abortSignal(signal))
            reload()
            setMessage('Display name saved.')
          })}>
            <label className="field">Display name<input className="input" name="name" required maxLength={80} defaultValue={currentName} /></label>
            <button className="button secondary" disabled={busy}>Save display name</button>
          </form>
        </section>}
        <section className="workspace-section">
          <h2>Change password</h2>
          <form className="settings-form" data-workspace-form aria-busy={busy} onSubmit={(event) => {
            const form = event.currentTarget
            void save(event, async (fields) => {
              const password = String(fields.get('password'))
              if (password !== fields.get('confirm')) throw new Error('The new passwords do not match.')
              try { await changePassword(client, user, String(fields.get('current')), password, challenge.take()) }
              finally { challenge.renew() }
              form.reset()
              setMessage('Password changed.')
            })
          }}>
            <label className="field">Current password<input className="input" name="current" type="password" autoComplete="current-password" required /></label>
            <label className="field">New password<input className="input" name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
            <label className="field">Confirm new password<input className="input" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></label>
            {challenge.field}
            <button className="button secondary" disabled={busy}>Change password</button>
          </form>
        </section>
        <section className="workspace-section">
          <h2>Workspace access</h2>
          <div className="page-actions">
            <button type="button" className="button secondary" onClick={signOut} disabled={signingOut}>Sign out</button>
            <GlobalSignOut onConfirm={signOutEverywhere} />
            {canLeave && <button type="button" className="button danger-quiet" onClick={() => setConfirming(true)} disabled={busy || lastAdmin}>Leave organization</button>}
          </div>
          {lastAdmin && <p className="muted">Another Admin is required before you can leave.</p>}
        </section>
      </>}
      {error && <p className="field-error settings-error" role="alert">{error}</p>}
      {confirming && <ConfirmDialog title="Leave organization?" description={`You will lose access to ${organization.name}.`}
        action="Leave organization" onClose={() => setConfirming(false)} onConfirm={async () => {
          if (busy) return
          setBusy(true)
          try {
            result(await client.rpc('leave_organization', { p_org: organization.id }).abortSignal(signal))
            leave()
          } catch (error) {
            return error instanceof Error ? error.message : 'Could not leave the organization. Try again.'
          } finally { if (!signal.aborted) setBusy(false) }
        }} />}
    </>}
  </div>
}
