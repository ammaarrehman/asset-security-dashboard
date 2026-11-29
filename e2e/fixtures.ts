import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test as base, expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

export const origin = 'https://asset-review.local'
/** The Pages site: the frozen v1 capstone at the original address, the v2 demo under demo/. */
export const basePath = '/asset-security-dashboard/'
export const demoPath = basePath + 'demo/'
export const demoUrl = origin + demoPath
export const v1Url = origin + basePath
export const v1StorageKey = 'asset-security-dashboard.inventory.v1'
export const storageKey = 'asset-security-dashboard.demo.v2'
/** Fixed clock: review dates in the demo seed are relative to this day. */
export const fixedNow = new Date('2026-11-11T15:00:00Z')

const root = path.resolve(import.meta.dirname, '..')
const pagesDist = path.join(root, 'dist', 'pages')
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const mime: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.csv': 'text/csv',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }

type Fixtures = { outside: string[]; errors: string[]; allowedPath: string }

/**
 * Serves dist/pages at the GitHub Pages path. Any request to another origin or outside the allowed
 * path (the demo's, unless a test opts into the whole site) is refused and recorded, and every test
 * fails if one happened or if the page logged an error.
 */
export const test = base.extend<Fixtures>({
  allowedPath: [demoPath, { option: true }],
  outside: async ({}, use) => { await use([]) },
  errors: async ({}, use) => { await use([]) },
  context: async ({ context, outside, allowedPath }, use) => {
    await context.route('**/*', async (route) => {
      const request = new URL(route.request().url())
      if (request.origin !== origin || !request.pathname.startsWith(allowedPath)) {
        outside.push(request.href)
        return route.abort('blockedbyclient')
      }
      const relative = decodeURIComponent(request.pathname.slice(basePath.length))
      const file = path.resolve(pagesDist, relative.endsWith('/') || !relative ? relative + 'index.html' : relative)
      if (!file.startsWith(pagesDist + path.sep)) return route.fulfill({ status: 403 })
      try {
        await route.fulfill({ body: await readFile(file), contentType: mime[path.extname(file)] ?? 'application/octet-stream' })
      } catch {
        await route.fulfill({ status: 404, body: 'Not found' })
      }
    })
    await use(context)
  },
  page: async ({ page, outside, errors }, use) => {
    await page.clock.setFixedTime(fixedNow)
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    await use(page)
    expect(outside, 'requests outside the demo path').toEqual([])
    expect(errors, 'page errors').toEqual([])
  },
})
export { expect }

export async function openDemo(page: Page, hash = '') {
  await page.goto(demoUrl + (hash ? '#' + hash : ''))
  await page.locator('h1').first().waitFor()
  await page.evaluate((key) => localStorage.removeItem(key), storageKey)
  await page.reload()
  await settle(page)
}

/** Waits for fonts and any finite entrance animation, so scans and captures see the settled page. */
export async function settle(page: Page) {
  await page.locator('h1').first().waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => {})))
  })
}

export async function storedCount(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).assets.length as number, storageKey)
}

export async function expectNoAxeViolations(page: Page, label: string) {
  await settle(page)
  // Each navigation has a fresh window. Reuse axe across states in the same document.
  if (!await page.evaluate(() => 'axe' in window)) await page.addScriptTag({ path: axePath })
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (options: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe
    const results = await axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    return results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target.join(' ')) }))
  })
  expect(violations, label).toEqual([])
}

/** The page never scrolls sideways; a data table may only if allowed. */
export async function expectNoOverflow(page: Page, label: string, allowTableScroll = false) {
  const layout = await page.evaluate(() => {
    const table = document.querySelector('.table-scroll')
    return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      tableWidth: table?.clientWidth, tableScrollWidth: table?.scrollWidth }
  })
  expect(layout.scrollWidth, `${label}: page overflow`).toBe(layout.width)
  if (layout.tableWidth && !allowTableScroll) expect(layout.tableScrollWidth, `${label}: table overflow`).toBe(layout.tableWidth)
}

export async function expectFocused(locator: Locator) {
  await expect(locator).toBeFocused()
}

export function navigationLink(page: Page, name: string) {
  return page.getByRole('navigation', { name: /^(Main|Primary) navigation$/ }).getByRole('link', { name, exact: true })
}

async function revealNavigation(page: Page) {
  const dialog = page.getByRole('dialog', { name: /^(More navigation|Navigation)$/ })
  if (await dialog.isVisible()) return
  const menu = page.getByRole('button', { name: /^(Open navigation|More)$/ })
  if (await menu.isVisible()) {
    await menu.click()
    await expect(dialog).toBeVisible()
  }
}

export async function navigateByMenu(page: Page, name: string) {
  const link = navigationLink(page, name)
  if (name === 'Members & invitations') {
    await page.getByRole('button', { name: 'Account', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Manage members' }).click()
  } else {
    if (!await link.isVisible()) await revealNavigation(page)
    await link.click()
  }
}

export async function signOutByMenu(page: Page) {
  const account = page.getByRole('button', { name: 'Account', exact: true })
  if (await account.isVisible()) {
    await account.click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
  } else {
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  }
}

export const ui = (page: Page) => ({
  modal: () => page.getByRole('dialog').and(page.locator('.modal')),
  panel: () => page.locator('[data-device-panel]'),
  button: (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }),
  nav: (name: string) => navigationLink(page, name),
  statusFilter: (name: string | RegExp) => page.getByRole('group', { name: 'Security status filter' }).getByRole('button', { name }),
  categoryFilter: (name: string | RegExp) => page.getByRole('group', { name: 'Finding category' }).getByRole('button', { name }),
  close: async () => {
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[open]')).toHaveCount(0)
  },
  goto: async (name: string) => {
    await navigateByMenu(page, name)
    await expect(page.getByRole('heading', { name, level: 1 })).toBeFocused()
  },
  revealNavigation: () => revealNavigation(page),
  resetDemo: async () => {
    const reset = page.getByRole('button', { name: 'Reset demo', exact: true })
    if (!await reset.isVisible()) await revealNavigation(page)
    await reset.click()
  },
})
