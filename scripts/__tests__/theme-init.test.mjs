import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('pre-paint theme script', () => {
  it('is the same file in both builds and contains no inline-script dependency', () => {
    const demo = readFileSync(new URL('../../public/theme-init.js', import.meta.url), 'utf8')
    const workspace = readFileSync(new URL('../../public-workspace/theme-init.js', import.meta.url), 'utf8')
    expect(workspace).toBe(demo)
    expect(demo).toContain("'asset-security-dashboard.theme'")
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain('<script src="%BASE_URL%theme-init.js"></script>')
    expect(html.match(/<script(?![^>]*\bsrc=)[^>]*>/g)).toBeNull()
  })
})
