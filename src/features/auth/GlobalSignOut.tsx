import { useRef, useState } from 'react'
import { ConfirmDialog } from '../../ui/Modal'

export function GlobalSignOut({ onConfirm }: { onConfirm: () => Promise<string | undefined> }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  return <>
    <button type="button" className="button danger-quiet" onClick={() => setOpen(true)}>Sign out on all devices</button>
    {open && <ConfirmDialog title="Sign out on all devices?"
      description="This signs your account out across workspaces. Other devices may retain access until the server treats their current access tokens as expired."
      action={pending ? 'Signing out…' : 'Sign out on all devices'} pending={pending}
      onClose={() => { if (!submitting.current) setOpen(false) }}
      onConfirm={async () => {
        if (submitting.current) return
        submitting.current = true
        setPending(true)
        try {
          const message = await onConfirm()
          if (!message) setOpen(false)
          return message
        } finally {
          submitting.current = false
          setPending(false)
        }
      }} />}
  </>
}
