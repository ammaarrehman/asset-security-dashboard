import { useEffect, useRef, useState } from 'react'
import { turnstileOrigin } from '../../data/supabase/config'

type Turnstile = {
  render: (node: HTMLElement, options: {
    sitekey: string
    callback: (token: string) => void
    'expired-callback': () => void
    'error-callback': () => void
    size: 'flexible'
    'response-field': false
  }) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

const sitekey = import.meta.env.VITE_WORKSPACE_TURNSTILE_SITEKEY
const api = () => (window as Window & { turnstile?: Turnstile }).turnstile
let loading: Promise<Turnstile> | undefined

function loadTurnstile() {
  const loaded = api()
  if (loaded) return Promise.resolve(loaded)
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => { script.remove(); reject(new Error('Security check unavailable')) }
    script.src = turnstileOrigin + '/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.addEventListener('error', fail, { once: true })
    script.addEventListener('load', () => {
      const turnstile = api()
      if (turnstile) resolve(turnstile)
      else fail()
    }, { once: true })
    document.head.append(script)
  }).catch((error) => { loading = undefined; throw error })
  return loading
}

class ChallengeRequired extends Error {}

export function useAuthChallenge() {
  const proof = useRef('')
  const widget = useRef<{ api: Turnstile; id: string }>(undefined)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // The invitation password form mounts only after its preview resolves.
  const [container, setContainer] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!sitekey || !container) return
    let disposed = false
    void loadTurnstile().then((turnstile) => {
      if (disposed) return
      const id = turnstile.render(container, {
        sitekey,
        size: 'flexible',
        'response-field': false,
        callback: (token) => { if (!disposed) { proof.current = token; setFailed(false) } },
        'expired-callback': () => { proof.current = '' },
        'error-callback': () => { if (!disposed) { proof.current = ''; setFailed(true) } },
      })
      widget.current = { api: turnstile, id }
    }).catch(() => { if (!disposed) setFailed(true) })
    return () => {
      disposed = true
      if (widget.current) widget.current.api.remove(widget.current.id)
      widget.current = undefined
      proof.current = ''
    }
  }, [attempt, container])

  return {
    field: sitekey ? <><div ref={setContainer} />
      {failed && <button type="button" className="button quiet" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>
        Retry security check
      </button>}</> : null,
    take() {
      if (!sitekey) return undefined
      const token = proof.current
      if (!token) throw new ChallengeRequired('Complete the security check and try again.')
      proof.current = ''
      return token
    },
    message(error: unknown) { return error instanceof ChallengeRequired ? error.message : undefined },
    renew() {
      if (!proof.current && widget.current) widget.current.api.reset(widget.current.id)
    },
  }
}
