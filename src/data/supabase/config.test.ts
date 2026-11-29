import { expect, it } from 'vitest'
import { betaOrigin, localOrigin, parseWorkspaceConfig, workspaceHeaders } from './config'

const key = 'sb_publishable_' + 'a'.repeat(24)
const api = 'https://abcdefghijklmnopqrst.supabase.co'

it('binds a production workspace to the approved origin and one exact HTTPS backend', () => {
  expect(parseWorkspaceConfig('beta', api, key)).toEqual({ url: api, key, origin: betaOrigin })
  for (const address of [api + '/', api + '.example.test', api + '/auth', api + '?next=1', api.replace('https', 'http'),
    'https://other.example.test', 'http://127.0.0.1:55421', api + '@127.0.0.1']) {
    expect(parseWorkspaceConfig('beta', address, key)).toBeNull()
  }
  expect(parseWorkspaceConfig('beta', api, 'sb_' + 'secret_' + 'x'.repeat(24))).toBeNull()
  expect(parseWorkspaceConfig('beta', api)).toBeNull()
})

it('keeps local workspace configuration isolated and emits a deny-by-default CSP for beta', () => {
  expect(parseWorkspaceConfig('local', 'http://127.0.0.1:55421', key)?.origin).toBe(localOrigin)
  expect(parseWorkspaceConfig('local', 'http://127.0.0.1:99999', key)).toBeNull()
  expect(parseWorkspaceConfig('local', api, key)).toBeNull()
  const headers = workspaceHeaders(api)
  expect(headers).toContain("default-src 'none'")
  expect(headers).toContain("frame-ancestors 'none'")
  expect(headers).toContain(`connect-src 'self' ${api};`)
  expect(headers).toContain('Referrer-Policy: no-referrer')
  expect(headers).not.toMatch(/unsafe-inline|unsafe-eval|127\.0\.0\.1/)
})

it('allows the Turnstile script and frame only when the workspace build opts in', () => {
  const origin = 'https://challenges.cloudflare.com'
  expect(workspaceHeaders(api)).not.toContain(origin)
  const headers = workspaceHeaders(api, true)
  expect(headers).toContain(`script-src 'self' ${origin};`)
  expect(headers).toContain(`frame-src ${origin}`)
  expect(headers).toContain(`connect-src 'self' ${api};`)
})
