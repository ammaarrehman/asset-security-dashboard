export const betaOrigin = 'https://workspace.example.test'
export const turnstileOrigin = 'https://challenges.cloudflare.com'
export const localOrigin = 'http://127.0.0.1:5173'

export function parseWorkspaceConfig(target: 'local' | 'beta', url?: string, key?: string) {
  if (!key || !/^sb_publishable_[\w-]{20,}$/.test(key) || !url) return null
  const api = target === 'beta' ? /^https:\/\/[a-z0-9]{20}\.supabase\.co$/ : /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/
  if (!api.test(url) || (target === 'local' && Number(url.split(':').at(-1)) > 65535)) return null
  return { url, key, origin: target === 'beta' ? betaOrigin : localOrigin }
}

export function workspaceHeaders(apiOrigin: string, turnstile = false) {
  const policy = ["default-src 'none'", `script-src 'self'${turnstile ? ' ' + turnstileOrigin : ''}`, "style-src 'self'", "img-src 'self'",
    "font-src 'self'", `connect-src 'self' ${apiOrigin}`, "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"]
  if (turnstile) policy.push('frame-src ' + turnstileOrigin)
  return [
    '/*',
    `  Content-Security-Policy: ${policy.join('; ')}`,
    '  Referrer-Policy: no-referrer',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Strict-Transport-Security: max-age=31536000',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
    '  X-Robots-Tag: noindex, nofollow',
    '',
  ].join('\n')
}
