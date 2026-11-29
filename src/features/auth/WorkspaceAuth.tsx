import { ArrowLeft, ArrowRight, ArrowUpRight, CircleAlert, Info } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode, Ref } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Session } from '@supabase/supabase-js'
import { BrandLockup } from '../../brand/BrandMark'
import { roleLabels } from '../../domain/followUps'
import type { WorkspaceRole } from '../../domain/followUps'
import { createWorkspaceClient, workspaceConfig } from '../../data/supabase/client'
import type { WorkspaceClient } from '../../data/supabase/client'
import { signInToWorkspace, withWorkspaceSessionChange } from '../../data/supabase/workspaceSessions'
import { AuthIllustration } from './AuthIllustration'
import { useAuthChallenge } from './TurnstileChallenge'
import './auth.css'

const invitationPattern = /^[a-f0-9]{64}$/
type Invitation = { email: string; organization_name: string; role: WorkspaceRole }

function signInError(status?: number) {
  if (status === 429) return 'Too many attempts. Wait a few minutes and try again.'
  if (!status || status >= 500) return 'The sign-in service is unavailable. Try again.'
  return 'Unable to sign in. Check your email and password.'
}

export function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="auth">
    <header className="auth-head"><BrandLockup caption="Organization workspace" /></header>
    <main className="auth-main" id="main-content">{children}</main>
    <div className="auth-side technical-grid">
      <AuthIllustration />
      <div className="auth-context">
        <p className="auth-statement">A shared record of who looks after what.</p>
        <p>See which devices your team looks after and what needs a follow-up.</p>
      </div>
    </div>
  </div>
}

function AuthIntro({ title, heading, children }: { title: string; heading?: Ref<HTMLHeadingElement>; children?: ReactNode }) {
  return <div className="auth-intro">
    <h1 ref={heading} tabIndex={heading ? -1 : undefined}>{title}</h1>
    {children && <p>{children}</p>}
  </div>
}

function AuthFeedback({ children, error = false, focusTarget }: {
  children: ReactNode; error?: boolean; focusTarget?: Ref<HTMLParagraphElement>
}) {
  return <p className="auth-feedback" ref={focusTarget} tabIndex={focusTarget ? -1 : undefined} role={error ? 'alert' : 'status'}>
    {error ? <CircleAlert size={16} aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}
    {children}
  </p>
}

function AuthBack({ toSignIn = false }: { toSignIn?: boolean }) {
  return <div className="auth-links">
    <Link className="text-link" to="/" state={toSignIn ? { fromRecovery: true } : undefined}>
      <ArrowLeft size={16} aria-hidden="true" />{toSignIn ? 'Back to sign in' : 'Back to workspace'}
    </Link>
  </div>
}

export function SignIn({ client, error: initialError, passwordUpdated, fromRecovery, globallySignedOut }: {
  client: WorkspaceClient | null; error?: string; passwordUpdated?: boolean; fromRecovery?: boolean; globallySignedOut?: boolean
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const challenge = useAuthChallenge()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (fromRecovery) heading.current?.focus()
  }, [fromRecovery])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!client || busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const { error } = await signInToWorkspace(client, String(form.get('email')).trim(), String(form.get('password')), challenge.take())
      if (error) setError(signInError(error.status))
    } catch (error) {
      setError(challenge.message(error) ?? 'The sign-in service is unavailable. Try again.')
    } finally { challenge.renew(); setBusy(false) }
  }

  return <AuthLayout><form className="auth-form" onSubmit={(event) => void signIn(event)}>
    <AuthIntro title="Sign in" heading={heading}>Use the email address from your workspace invitation.</AuthIntro>
    {passwordUpdated && <AuthFeedback>Password updated. Sign in with your new password.</AuthFeedback>}
    {globallySignedOut && <AuthFeedback>Sign-out on all devices was confirmed. Previously issued access tokens may work until the server treats them as expired.</AuthFeedback>}
    <div className="auth-fields">
      <label className="field">Email<input className="input" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
      <label className="field">Password<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
      {(error || initialError) && <AuthFeedback error>{error || initialError}</AuthFeedback>}
      {client && challenge.field}
      <button className="button primary" type="submit" disabled={!client} aria-disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={17} aria-hidden="true" />
      </button>
    </div>
    {!client && <AuthFeedback>Workspace setup required. Start the local workspace with the development command.</AuthFeedback>}
    <div className="auth-links">
      {client && <Link className="text-link" to="/forgot">Forgot password</Link>}
      <a className="text-link auth-demo-link" href="https://ammaarrehman.github.io/asset-security-dashboard/demo/">Try the public demo <ArrowUpRight size={14} aria-hidden="true" /></a>
    </div>
  </form></AuthLayout>
}

export function ForgotPassword({ client }: { client: WorkspaceClient }) {
  const [challengeError, setChallengeError] = useState('')
  const [request, setRequest] = useState<'idle' | 'pending' | 'accepted' | 'failed'>('idle')
  const challenge = useAuthChallenge()
  const heading = useRef<HTMLHeadingElement>(null)
  const submitButton = useRef<HTMLButtonElement>(null)
  const outcome = useRef<HTMLParagraphElement>(null)
  const busy = request === 'pending'
  useEffect(() => {
    if (request === 'idle') heading.current?.focus()
    if (request === 'failed') submitButton.current?.focus()
    if (request === 'accepted') outcome.current?.focus()
  }, [request])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const email = String(new FormData(event.currentTarget).get('email')).trim()
    setRequest('pending')
    setChallengeError('')
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: new URL('/auth/recover', workspaceConfig()!.origin).href,
        captchaToken: challenge.take(),
      })
      // The provider's address-specific mail-frequency denial shares the success copy.
      setRequest(error && error.code !== 'over_email_send_rate_limit' ? 'failed' : 'accepted')
    } catch (error) {
      setChallengeError(challenge.message(error) ?? '')
      setRequest('failed')
    } finally { challenge.renew() }
  }

  return <AuthLayout><form className="auth-form" onSubmit={(event) => void submit(event)}>
    <AuthIntro title="Reset your password" heading={heading}>
      {request !== 'accepted' && 'Enter your workspace email to request a reset link.'}
    </AuthIntro>
    {request === 'accepted' ?
      <AuthFeedback focusTarget={outcome}>If the address has an account, a reset link will arrive by email.</AuthFeedback> :
      <div className="auth-fields"><label className="field">Email<input className="input" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} readOnly={busy} required /></label>
        {request === 'failed' && <AuthFeedback error>{challengeError || 'We couldn’t confirm the reset request. Try again.'}</AuthFeedback>}
        {challenge.field}
        <button ref={submitButton} type="submit" className="button primary" aria-disabled={busy}>
          {busy ? 'Requesting reset…' : request === 'failed' ? 'Try again' : 'Send reset link'}
        </button></div>}
    <AuthBack toSignIn />
  </form></AuthLayout>
}

export function MailCallback({ client, token, kind }: {
  client: WorkspaceClient; token: string; kind: 'recovery' | 'signup' | 'invite'
}) {
  const [mailClient] = useState(() => createWorkspaceClient(workspaceConfig()!, false))
  const [verified, setVerified] = useState(false)
  const [resetUser, setResetUser] = useState<string>()
  const [setupComplete, setSetupComplete] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const navigate = useNavigate()
  const usable = /^[\w-]{20,160}$/.test(token)
  const setup = kind === 'invite'

  async function verify() {
    if (!usable || pending.current) return
    pending.current = true
    setError('')
    setBusy(true)
    try {
      const { data, error } = await mailClient.auth.verifyOtp({ token_hash: token, type: kind })
      if (error) setError('This email link is unavailable or has already been used.')
      else if (kind !== 'signup') setVerified(true)
      else {
        await withWorkspaceSessionChange(async () => {
          const current = await client.auth.getSession()
          // Confirmation verifies the mailbox without replacing a signed-in account.
          if (!current.data.session && data.session) await client.auth.setSession(data.session)
        })
        navigate('/', { replace: true })
      }
    } catch { setError('The sign-in service is unavailable. Try again.') }
    finally { pending.current = false; setBusy(false) }
  }

  async function finishRecovery(user: string) {
    try {
      const { error } = await mailClient.auth.signOut({ scope: 'global' })
      if (error) throw error
      await withWorkspaceSessionChange(async () => {
        const { data } = await client.auth.getSession()
        if (data.session?.user.id === user) await client.auth.signOut({ scope: 'local' })
      })
      navigate('/', { replace: true, state: { passwordUpdated: true } })
    } catch { setError('Your password was updated. Session revocation could not be confirmed.') }
  }

  async function setPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!verified || pending.current) return
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password'))
    if (password !== fields.get('confirm')) { setError('The passwords do not match.'); return }
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const { data, error } = await mailClient.auth.updateUser({ password })
      if (error || !data.user) { setError('The password could not be updated. Use a different password or request a new link.'); return }
      if (setup) {
        // Keep the setup session separate from any workspace session in this browser.
        void mailClient.auth.signOut({ scope: 'local' }).catch(() => {})
        setSetupComplete(true)
        return
      }
      setResetUser(data.user.id)
      await finishRecovery(data.user.id)
    } catch { setError('The password could not be updated. Try again.') }
    finally { pending.current = false; setBusy(false) }
  }

  async function retrySignOut(user: string) {
    setBusy(true)
    await finishRecovery(user)
    setBusy(false)
  }

  return <AuthLayout><div className="auth-form">
    <AuthIntro title={kind === 'signup' ? 'Confirm your email' : setup ? 'Set up your workspace account' : 'Set a new password'}>
      {verified && !resetUser && !setupComplete && 'Use at least 12 characters for your new password.'}
      {setup && !verified && usable && 'This link sets up the invited account and keeps your current workspace sign-in.'}
    </AuthIntro>
    {!usable ? <AuthFeedback error>Open a current email link to continue.</AuthFeedback> : setupComplete ?
      <AuthFeedback>Password set. Reopen the workspace invitation from your Admin and sign in with the invited email.</AuthFeedback> : resetUser ?
      <button className="button primary" disabled={busy} onClick={() => void retrySignOut(resetUser)}>Finish signing out</button> : verified ?
      <form className="auth-fields" onSubmit={(event) => void setPassword(event)}>
        <label className="field">New password<input className="input" name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
        <label className="field">Confirm password<input className="input" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></label>
        <button className="button primary" disabled={busy}>{busy ? 'Updating password…' : 'Update password'}</button>
      </form> : <button className="button primary" disabled={busy} onClick={() => void verify()}>
        {busy ? 'Checking email link…' : kind === 'signup' ? 'Confirm email' : 'Continue from email link'}
      </button>}
    {error && <AuthFeedback error>{error}</AuthFeedback>}
    <AuthBack />
  </div></AuthLayout>
}

export function InviteScreen({ client, token, session, onAccepted, onSwitchAccount, authError }: {
  client: WorkspaceClient; token: string; session: Session | null; onAccepted: (org: string) => void
  onSwitchAccount: () => Promise<void>; authError?: string
}) {
  const challenge = useAuthChallenge()
  const [preview, setPreview] = useState<Invitation | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      if (!invitationPattern.test(token)) { setPreview(null); return }
      const { data, error } = await client.rpc('preview_invitation', { p_token: token }).abortSignal(controller.signal)
      if (!controller.signal.aborted) {
        if (error) setError('The invitation could not be loaded. Try again.')
        setPreview(data?.[0] ?? null)
      }
    }
    void load()
    return () => controller.abort()
  }, [client, token])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!preview || busy) return
    const password = String(new FormData(event.currentTarget).get('password'))
    setBusy(true)
    setError('')
    try {
      const { error } = await signInToWorkspace(client, preview.email, password, challenge.take())
      if (error) setError(signInError(error.status))
    } catch (error) { setError(challenge.message(error) ?? 'The sign-in service is unavailable. Try again.') }
    finally { challenge.renew(); setBusy(false) }
  }

  async function accept() {
    setBusy(true)
    setError('')
    try {
      const { data, error } = await client.rpc('accept_invitation', { p_token: token })
      if (error || !data) { setPreview(null); setError('This invitation is unavailable.'); return }
      onAccepted(data)
      navigate('/', { replace: true })
    } catch { setError('The invitation could not be accepted. Try again.') }
    finally { setBusy(false) }
  }

  return <AuthLayout><div className="auth-form">
    <AuthIntro title="Workspace invitation">
      {preview && <>You’ve been invited to join <strong>{preview.organization_name}</strong>.</>}
    </AuthIntro>
    {preview === undefined ? <AuthFeedback>Checking invitation…</AuthFeedback> : !preview ? <p>This invitation is unavailable. Ask an Admin for a current link.</p> : <>
      <dl className="auth-invitation">
        <div><dt>Invited email</dt><dd>{preview.email}</dd></div>
        <div><dt>Workspace role</dt><dd>{roleLabels[preview.role]}</dd></div>
      </dl>
      {session ? (session.user.email?.toLowerCase() === preview.email.toLowerCase()
        ? <button className="button primary" disabled={busy} onClick={() => void accept()}>{busy ? 'Accepting invitation…' : 'Accept invitation'}</button>
        : <><p>Sign in with the invited email to continue.</p><button className="button secondary" onClick={() => void onSwitchAccount()}>Sign out to switch accounts</button></>)
        : <><p>First time here? Use the separate account setup email to set your password, then reopen this invitation.</p>
          <form className="auth-fields" onSubmit={(event) => void submit(event)}>
            <label className="field">Password<input className="input" name="password" type="password" required autoComplete="current-password" /></label>
            {challenge.field}
            <button className="button primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to accept'}</button>
          </form></>}
    </>}
    {(error || authError) && <AuthFeedback error>{error || authError}</AuthFeedback>}
    <AuthBack />
  </div></AuthLayout>
}
