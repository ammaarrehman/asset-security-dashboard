import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useAppState } from '../../app/AppState'
import { result } from '../../data/supabase/WorkspaceDataSource'
import type { Organization } from '../../data/supabase/WorkspaceDataSource'
import type { WorkspaceClient } from '../../data/supabase/client'
import { roleLabels } from '../../domain/followUps'
import type { Member, WorkspaceRole } from '../../domain/followUps'
import { ConfirmDialog } from '../../ui/Modal'
import { ActionMenu } from '../../ui/Menu'

type PendingInvite = { id: string; email: string; role: WorkspaceRole; expires_at: string }
type TeamChange = { member: Member; role?: WorkspaceRole }

export function TeamPage({ client, organization, user, signal }: {
  client: WorkspaceClient; organization: Organization; user: string; signal: AbortSignal
}) {
  const { members, perform, setMessage } = useAppState()
  const [invites, setInvites] = useState<PendingInvite[]>()
  const [error, setError] = useState('')
  const [inviteError, setInviteError] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [change, setChange] = useState<TeamChange>()
  const org = organization.id

  useEffect(() => {
    async function load() {
      try {
        const rows = result(await client.from('invitations').select('id,email,role,expires_at').eq('org_id', org)
          .is('accepted_at', null).is('revoked_at', null).order('created_at', { ascending: false }).abortSignal(signal))
        setInvites(rows)
      } catch {
        if (!signal.aborted) setError('Invitations could not be loaded.')
      }
    }
    void load()
  }, [client, org, revision, signal])

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setBusy(true)
    setInviteError('')
    setLink('')
    try {
      const [invitation] = result(await client.rpc('create_invitation', {
        p_org: org, p_email: String(fields.get('email')).trim(), p_role: fields.get('role') as WorkspaceRole,
      }).abortSignal(signal))
      setLink(new URL('/invite#' + invitation.token, window.location.origin).href)
      setRevision((value) => value + 1)
      form.reset()
    } catch (error) { if (!signal.aborted) setInviteError((error as Error).message) }
    finally { setBusy(false) }
  }

  async function revoke(id: string) {
    setError('')
    const error = await perform(async () => {
      result(await client.rpc('revoke_invitation', { p_org: org, p_id: id }).abortSignal(signal))
    })
    if (error) setError(error)
    else { setLink(''); setRevision((value) => value + 1); setMessage('Invitation revoked.') }
  }

  async function saveMember(change: TeamChange) {
    const error = await perform(async () => {
      const args = { p_org: org, p_user: change.member.id }
      result(await (change.role
        ? client.rpc('change_member_role', { ...args, p_role: change.role })
        : client.rpc('remove_member', args)).abortSignal(signal))
    })
    if (!error) { setChange(undefined); setMessage(change.role ? 'Member role updated.' : 'Member removed.') }
    return error
  }

  return <div className="page">
    <div className="page-header"><div><h1 tabIndex={-1}>Members & invitations</h1><p>Manage access to {organization.name}.</p></div></div>
    <section className="workspace-section"><h2>Members</h2><ul className="finding-list">
      {members.map((member) => <li className="finding-row team-row" key={member.id}>
        <strong>{member.displayName}{member.id === user ? ' (you)' : ''}</strong>
        {member.id === user ? <span>{roleLabels.admin}</span> :
          <div className="page-actions">
            <span>{member.role ? roleLabels[member.role] : 'Unknown role'}</span>
            <ActionMenu label="Change role" accessibleLabel={`Change role for ${member.displayName}`}
              buttonClass="button secondary compact" items={(Object.keys(roleLabels) as WorkspaceRole[])
                .filter((role) => role !== member.role)
                .map((role) => ({ label: roleLabels[role], onSelect: () => setChange({ member, role }) }))} />
            <button type="button" className="button danger-quiet" onClick={() => setChange({ member })}>Remove<span className="sr-only"> {member.displayName}</span></button>
          </div>}
      </li>)}
    </ul></section>
    <section className="workspace-section"><h2>Invite a member</h2>
      <form className="invite-fields" data-workspace-form aria-busy={busy} onSubmit={(event) => void invite(event)}>
        <label className="field">Email<input type="email" className="input" name="email" required /></label>
        <label className="field">Role<select className="select" name="role" defaultValue="worker">
          {Object.entries(roleLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select></label>
        <button className="button primary" disabled={busy}>Create invitation</button>
      </form>
      {inviteError && <p className="field-error" role="alert">{inviteError}</p>}
      {link && <div className="workspace-section"><label className="field">Invitation link
        <input className="input" value={link} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
        <p className="muted">Copy this one-time link and share it with the invited person. It expires in seven days.</p>
      </div>}
    </section>
    <section className="workspace-section"><h2>Pending invitations</h2>
      {invites ? (invites.length ? <ul className="finding-list">
        {invites.map(({ id, email, role, expires_at }) => <li className="finding-row team-row" key={id}>
          <span>{email} · {roleLabels[role]}{Date.parse(expires_at) <= Date.now() ? ' · Expired' : ''}</span>
          <button className="button secondary compact" type="button" onClick={() => void revoke(id)}>Revoke<span className="sr-only"> {email}</span></button>
        </li>)}</ul> : <p className="muted">No pending invitations.</p>) : !error && <p role="status">Loading invitations…</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </section>
    {change && <ConfirmDialog title={change.role ? 'Change member role?' : 'Remove member?'}
      description={change.role ? `Change ${change.member.displayName} to ${roleLabels[change.role]}?` :
        `${change.member.displayName} will lose access and their assignments will be cleared.`}
      danger={!change.role} action={change.role ? 'Change role' : 'Remove member'} onClose={() => setChange(undefined)}
      onConfirm={() => saveMember(change)} />}
  </div>
}
