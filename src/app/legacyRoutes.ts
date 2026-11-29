const legacyPath = /^\/(inventory|map|it-work|follow-ups|team|audit)(?=\/|$)/
const destinations: Record<string, string> = {
  inventory: '/devices', map: '/organization', 'it-work': '/work', 'follow-ups': '/work',
  team: '/settings/members', audit: '/activity',
}

export function legacyDestination(pathname: string, search: string, hash: string) {
  const match = legacyPath.exec(pathname)
  if (!match || (match[1] !== 'inventory' && pathname.length !== match[0].length && pathname.slice(match[0].length) !== '/')) return
  const path = destinations[match[1]] + (match[1] === 'inventory' ? pathname.slice(match[0].length) : '')
  if (match[1] !== 'inventory') return path + search + hash
  const params = new URLSearchParams(search)
  const status = params.get('status')
  if (status !== 'attention' && status !== 'unknown') return path + search + hash
  if (!params.has('view')) params.set('view', status === 'attention' ? 'gaps' : 'verify')
  params.delete('status')
  return path + '?' + params + hash
}
