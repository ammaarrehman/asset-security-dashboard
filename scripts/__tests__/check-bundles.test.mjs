import { describe, expect, it } from 'vitest'
import { demoForbidden, findSecrets } from '../check-bundles.mjs'

const jwt = (payload) => [
  Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify(payload)).toString('base64url'),
  'c2lnbmF0dXJlLXBsYWNlaG9sZGVy',
].join('.')

describe('secret detection', () => {
  it('finds a Supabase secret key and a service-role JWT', () => {
    expect(findSecrets('key=sb_secret_' + 'x'.repeat(32))).toEqual(['Supabase secret key'])
    expect(findSecrets(`const k = "${jwt({ role: 'service_role', iss: 'supabase' })}"`)).toEqual(['service-role JWT'])
  })

  it('ignores documentation that names the format and tokens for ordinary roles', () => {
    expect(findSecrets('The secret key starts with `sb_secret_` and must never be committed.')).toEqual([])
    expect(findSecrets(jwt({ role: 'authenticated' }))).toEqual([])
  })

  it('treats any Supabase reference as forbidden in the demo build', () => {
    const matches = (text) => demoForbidden.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name)
    expect(matches('fetch("https://abc.supabase.co/rest/v1/assets")')).toContain('Supabase client or address')
    expect(matches('<main data-build="asd-workspace-build">')).toContain('workspace build marker')
    expect(matches('const records = localStorage.getItem(key)')).toEqual([])
  })
})
