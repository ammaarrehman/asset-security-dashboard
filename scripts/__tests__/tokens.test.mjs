import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8')

// Recomputes docs/v2/DESIGN_SYSTEM.md section 2.2 from tokens.css. Changing a token below a floor fails.

function block(marker) {
  const start = css.indexOf(marker)
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  return Object.fromEntries([...css.slice(open + 1, close).matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)]
    .map(([, name, value]) => [name, value.trim()]))
}

const themes = { light: block('/* theme: light */'), dark: block('/* theme: dark */') }

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const surfaces = ['bg-app', 'bg-surface', 'bg-raised', 'bg-hover', 'bg-selected']
const text = ['text-primary', 'text-secondary', 'text-tertiary', 'accent', 'status-ok', 'status-gap', 'status-unknown', 'danger']
const nonText = ['border-control', 'accent-strong']
const washes = [['status-ok', 'wash-ok'], ['status-gap', 'wash-gap'], ['status-unknown', 'wash-unknown'], ['danger', 'wash-danger'],
  ['text-primary', 'wash-ok'], ['text-primary', 'wash-gap'], ['text-primary', 'wash-unknown'], ['text-primary', 'wash-danger']]
const graphicTokens = ['viz-ok', 'viz-gap', 'viz-gap-edge', 'viz-unknown', 'viz-track', 'viz-hatch-bg', 'brand-back', 'brand-front']

describe.each(Object.entries(themes))('%s theme tokens', (_, tokens) => {
  it('defines every semantic color', () => {
    for (const name of [...surfaces, ...text, ...nonText, ...graphicTokens, 'wash-accent', 'on-accent', 'on-danger', 'border-subtle', 'border-default']) {
      expect(tokens[name], name).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('keeps all text at 4.5:1 or more on every surface', () => {
    for (const foreground of text) for (const surface of surfaces) {
      expect(contrast(tokens[foreground], tokens[surface]), `${foreground} on ${surface}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps control borders and the focus ring at 3:1 or more on every surface', () => {
    for (const foreground of nonText) for (const surface of surfaces) {
      expect(contrast(tokens[foreground], tokens[surface]), `${foreground} on ${surface}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps status words readable on their own washes', () => {
    for (const [foreground, wash] of washes) {
      expect(contrast(tokens[foreground], tokens[wash]), `${foreground} on ${wash}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps text on filled buttons readable', () => {
    expect(contrast(tokens['on-accent'], tokens.accent)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(tokens['on-accent'], tokens['accent-strong'])).toBeGreaterThanOrEqual(4.5)
    expect(contrast(tokens['on-danger'], tokens.danger)).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps the graphic marks and interlocking mark distinct from the surface', () => {
    for (const ink of ['viz-ok', 'viz-gap-edge', 'viz-unknown', 'brand-back', 'brand-front']) {
      expect(contrast(tokens[ink], tokens['bg-surface']), ink).toBeGreaterThanOrEqual(3)
    }
    expect(contrast(tokens['viz-unknown'], tokens['viz-hatch-bg']), 'unknown hatch').toBeGreaterThanOrEqual(3)
    expect(contrast(tokens['text-primary'], tokens['wash-accent']), 'next step').toBeGreaterThanOrEqual(4.5)
  })

  it('separates a recorded gap from a clear control by luminance', () => {
    expect(contrast(tokens['viz-gap'], tokens['viz-ok'])).toBeGreaterThanOrEqual(2.5)
  })
})

describe('theme wiring', () => {
  it('matches the specification table for the binding pairs', () => {
    expect(contrast(themes.dark['text-tertiary'], themes.dark['bg-selected'])).toBeCloseTo(5.24, 2)
    expect(contrast(themes.dark['border-control'], themes.dark['bg-selected'])).toBeCloseTo(3.73, 2)
    expect(contrast(themes.light['text-tertiary'], themes.light['bg-selected'])).toBeCloseTo(5.41, 2)
    expect(contrast(themes.light['border-control'], themes.light['bg-selected'])).toBeCloseTo(3.79, 2)
  })

  it('uses the same dark values for the system preference as for the explicit choice', () => {
    expect(block('prefers-color-scheme: dark) {\n  :root:not([data-theme])')).toEqual(themes.dark)
  })
})
