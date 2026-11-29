(() => {
  const mailPaths = new Set(['/auth/confirm', '/auth/recover', '/auth/setup', '/invite'])
  const credentials = new Set([
    'access_token', 'refresh_token', 'provider_token', 'provider_refresh_token',
    'id_token', 'code', 'token', 'token_hash', 'error_description',
  ])

  function scrub(capture) {
    const url = new URL(location.href)
    const fragment = url.hash.slice(1)
    const mailPath = mailPaths.has(url.pathname.toLowerCase().replace(/\/$/, ''))
    const canonicalMailPath = mailPaths.has(url.pathname)
    const routeQueryStart = fragment.startsWith('/') ? fragment.indexOf('?') : -1
    const fragmentQuery = fragment.slice(routeQueryStart + 1)
    const valid = url.pathname === '/invite' ? /^[a-f0-9]{64}$/ : /^[\w-]{20,160}$/
    const token = capture && canonicalMailPath && valid.test(fragment) ? fragment : ''
    let changed = false
    if (mailPath ? url.hash : [...new URLSearchParams(fragmentQuery).keys()].some((key) => credentials.has(key.toLowerCase()))) {
      url.hash = ''
      changed = true
    }
    if (mailPath && url.search) {
      url.search = ''
      changed = true
    } else {
      for (const key of [...url.searchParams.keys()]) {
        if (credentials.has(key.toLowerCase())) {
          url.searchParams.delete(key)
          changed = true
        }
      }
    }
    if (changed) history.replaceState(history.state, '', url.href)
    return token
  }

  // Scrub before the app and its imports run. Pass only an expected bare mail proof
  // to the callback, once, through memory. Ignore any later fragment credentials.
  const token = scrub(true)
  if (token) window.takeWorkspaceMailToken = () => {
    delete window.takeWorkspaceMailToken
    return token
  }
  addEventListener('hashchange', () => scrub(false))
  addEventListener('popstate', () => scrub(false))
})()
