import { demoUrl, expect, expectNoAxeViolations, openDemo, test, ui } from '../fixtures'
import { nextSteps, rankFollowUps } from '../../src/domain/insights'
import { classifyStatus, getFindings } from '../../src/domain/security'
import { makeDemoAssets } from '../../src/data/local/demoSeed'

// Phase 2.1 regressions: one block per corrected problem.

test.describe('1. phone device sheet', () => {
  for (const [width, height] of [[390, 844], [375, 667], [320, 568]] as const) {
    test(`covers the whole ${width}x${height} viewport, traps focus, locks the page, and closes on Escape`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openDemo(page, '/inventory')
      const trigger = ui(page).button('Outreach Laptop 03')
      await trigger.click()
      const sheet = page.locator('dialog.panel-dialog[open]')
      await expect(sheet).toBeVisible()
      await sheet.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
      const box = (await sheet.boundingBox())!
      expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([0, 0, width, height])
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden')
      // The footer actions are on screen and the body scrolls inside the sheet.
      const footer = await sheet.locator('.panel-foot').boundingBox()
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(height + 0.5)
      expect(await sheet.locator('.panel-body').evaluate((element) => getComputedStyle(element).overflowY)).toBe('auto')
      // Focus wraps inside the sheet in both directions, well past its four controls.
      for (let step = 0; step < 14; step++) {
        await page.keyboard.press(step < 7 ? 'Tab' : 'Shift+Tab')
        expect(await sheet.evaluate((element) => element.contains(document.activeElement)), `step ${step}`).toBe(true)
      }
      await expectNoAxeViolations(page, `sheet ${width}`)
      await page.keyboard.press('Escape')
      await expect(sheet).toHaveCount(0)
      await expect(trigger).toBeFocused()
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('visible')
    })
  }

  test('the docked panel at desktop width still sits below the top bar', async ({ page }) => {
    await openDemo(page, '/inventory/demo-1')
    const panel = await page.locator('aside.context-panel').boundingBox()
    expect(panel!.y).toBe(52)
  })
})

test.describe('3 and 6. control marks and review marks are explained without native tooltips', () => {
  test('headers name the column and a toggletip explains the marks by keyboard, pointer, and Escape', async ({ page }) => {
    await openDemo(page, '/inventory')
    const header = page.getByRole('columnheader', { name: /^Controls/ })
    await expect(header).toContainText('Controls')
    await expect(header).not.toContainText(/\bE\s*P\s*B\b/)
    const tip = page.getByRole('button', { name: 'What the control marks mean' })
    await tip.focus()
    await page.keyboard.press('Enter')
    const note = page.getByRole('note', { name: 'What the control marks mean' })
    await expect(note).toBeVisible()
    await expect(note.locator('ol li')).toHaveText(['Endpoint protection', 'Patch status', 'Backup status'])
    await expect(tip).toHaveAttribute('aria-expanded', 'true')
    await expectNoAxeViolations(page, 'controls toggletip open')
    await page.keyboard.press('Escape')
    await expect(note).toBeHidden()
    await expect(tip).toBeFocused()
    await tip.click()
    await expect(note).toBeVisible()
    await page.mouse.click(5, 880)
    await expect(note).toBeHidden()
    await page.getByRole('button', { name: 'What the review marks mean' }).click()
    await expect(page.getByRole('note', { name: 'What the review marks mean' })).toContainText('more than 90 days ago')
  })

  test('the app uses no title attributes for information', async ({ page }) => {
    for (const hash of ['/', '/inventory', '/inventory/demo-4', '/findings', '/method']) {
      await openDemo(page, hash)
      expect(await page.locator('[title]').count(), hash).toBe(0)
    }
    await page.setViewportSize({ width: 1024, height: 768 })
    await openDemo(page)
    expect(await page.locator('[title]').count(), 'rail').toBe(0)
  })

  test('rail item names appear on keyboard focus', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await openDemo(page)
    await expect(page.locator('.app')).toHaveAttribute('data-rail', '')
    const link = ui(page).nav('Devices')
    const label = link.locator('.nav-label')
    expect((await label.boundingBox())!.width).toBeLessThanOrEqual(1)
    await ui(page).nav('Home').focus()
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect(link).toBeFocused()
    const shown = await label.boundingBox()
    expect(shown!.width).toBeGreaterThan(40)
    expect(shown!.x).toBeGreaterThan((await link.boundingBox())!.x + 30)
    await expectNoAxeViolations(page, 'rail label shown')
  })

  test('phones show the control names beside their marks', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openDemo(page, '/inventory')
    await expect(page.locator('tbody tr').first().locator('.control-name')).toHaveText(['Endpoint', 'Patch', 'Backup'])
    await expect(page.locator('tbody tr').first().locator('.control-name').first()).toBeVisible()
  })
})

test.describe('4. phone inventory toolbar', () => {
  for (const [width, height, limit] of [[390, 844, 260], [375, 667, 260], [320, 568, 300]] as const) {
    test(`the first device starts within ${limit}px at ${width}x${height}, and import and export stay reachable`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openDemo(page, '/inventory')
      const first = await page.locator('tbody tr').first().boundingBox()
      expect(first!.y).toBeLessThanOrEqual(limit)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
      const menu = ui(page).button('CSV actions')
      await menu.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('menuitem', { name: 'Import CSV' })).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(page.getByRole('menuitem', { name: 'Export CSV' })).toBeFocused()
      await expectNoAxeViolations(page, `csv menu ${width}`)
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
      await menu.click()
      await page.getByRole('menuitem', { name: 'Import CSV' }).click()
      await expect(page.getByRole('dialog', { name: 'Import CSV' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(menu).toBeFocused()
    })
  }

  test('wider screens keep the separate import and export buttons', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await openDemo(page, '/inventory')
    await expect(ui(page).button('Import CSV')).toBeVisible()
    await expect(ui(page).button('CSV actions')).toBeHidden()
  })
})

test('5. Home preserves each short next step and reveals the full recommendation and finding action', async ({ page }) => {
  await openDemo(page)
  const today = await page.evaluate(() => new Date().toISOString().slice(0, 10))
  const rows = makeDemoAssets(today).map((asset) => {
    const findings = getFindings(asset, today)
    return { asset, findings, status: classifyStatus(findings) }
  })
  const ranked = rankFollowUps(rows)
  const priorities = page.getByRole('list', { name: 'Devices in priority order' })
  await expect(priorities.locator(':scope > li')).toHaveCount(ranked.length)
  for (const { asset, lead } of ranked) {
    const button = priorities.getByRole('button', { name: asset.name, exact: true })
    await expect(button).toHaveAccessibleDescription(nextSteps[lead.category])
  }
  const top = ranked[0]
  await expect(priorities.locator(':scope > li').first().getByRole('list', { name: 'Findings for this device' }).getByRole('listitem'))
    .toHaveCount(top.findings.length)
  const second = ranked[1]
  const trigger = priorities.getByRole('button', { name: second.asset.name, exact: true })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(priorities.getByText(second.lead.action, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(`^Review (finding|follow-up) for ${second.asset.name}$`) }).click()
  await expect(ui(page).panel()).toContainText(second.lead.action)
  void demoUrl
})

test('dark theme: the new toggletip, CSV menu, and sheet pass axe', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await openDemo(page, '/inventory')
  await page.getByRole('button', { name: 'What the control marks mean' }).click()
  await expectNoAxeViolations(page, 'dark toggletip')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await ui(page).button('CSV actions').click()
  await expectNoAxeViolations(page, 'dark csv menu')
  await page.keyboard.press('Escape')
  await ui(page).button('Outreach Laptop 03').click()
  await expectNoAxeViolations(page, 'dark sheet')
})
