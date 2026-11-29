import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { archiveDir, basePath, readManifest, sourceCommit, verifyArchive } from '../build-v1-archive.mjs'

describe('frozen v1 capstone archive', () => {
  it('matches its manifest byte for byte, with no missing or extra files', () => {
    expect(verifyArchive()).toEqual([])
  })

  it('records the baseline commit and the original address the QR code encodes', () => {
    const manifest = readManifest()
    expect(manifest.sourceCommit).toBe(sourceCommit)
    expect(manifest.basePath).toBe('/asset-security-dashboard/')
    // Hashes of the deployment verified live on 2026-11-16.
    expect(manifest.files['assets/index-DD3lNELC.js']).toBeDefined()
    expect(manifest.files['assets/index-djPhu4HA.css']).toBeDefined()
    expect(Object.keys(manifest.files)).toContain('index.html')
  })

  it('loads every asset from the original path, never from the v2 demo', () => {
    const html = readFileSync(path.join(archiveDir, 'index.html'), 'utf8')
    const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1])
    expect(references.length).toBeGreaterThan(0)
    for (const reference of references) {
      expect(reference.startsWith(basePath)).toBe(true)
      expect(reference.startsWith(basePath + 'demo/')).toBe(false)
    }
  })
})
