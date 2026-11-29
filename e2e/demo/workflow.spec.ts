import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { demoUrl, expect, expectNoAxeViolations, openDemo, storedCount, test, ui } from '../fixtures'

// Ported from scripts/verify-browser.mjs: the capstone walkthrough and the record workflows.
const sampleCsv = path.resolve(import.meta.dirname, '../../public/sample-assets.csv')

test('capstone walkthrough: correcting the patch status clears the finding everywhere', async ({ page }) => {
  const { panel, button, statusFilter, goto } = ui(page)
  await openDemo(page)
  await page.getByRole('group', { name: 'Recorded device totals' }).getByRole('button', { name: /devices · Recorded gap/ }).click()
  await expect(statusFilter(/With gaps/)).toHaveAttribute('aria-pressed', 'true')
  await button('Outreach Laptop 03').click()
  await panel().getByRole('button', { name: 'Edit device' }).click()
  await panel().getByLabel('Patch status').selectOption('Up to date')
  await panel().getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.toast')).toHaveText('Device updated.')
  await expect(panel().getByText('No gaps flagged in the record. Verify controls independently.')).toBeVisible()
  await goto('Home')
  await expect(page.getByRole('group', { name: 'Recorded device totals' }).getByRole('button', { name: '5 devices · Recorded gap' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Devices in priority order' }).getByRole('button', { name: 'Outreach Laptop 03', exact: true })).toHaveCount(0)
  await page.goto(demoUrl + '#/method')
  await expect.poll(() => page.locator('.flow-map').getByRole('button', { name: /^Patch management/ }).innerText()).toMatch(/\b2\b/)
})

test('add, export with formula protection, atomic CSV import, persistence, delete, and reset', async ({ page }) => {
  const { modal, panel, button, close, goto } = ui(page)
  await openDemo(page)
  await goto('Devices')

  // Script-like and formula-like input is stored and shown as plain text.
  await button('Add device').click()
  const formulaName = '=' + 'A'.repeat(99)
  await modal().getByLabel('Device name').fill(formulaName)
  await modal().getByLabel('Notes').fill('<img src=x onerror=alert(1)>')
  await modal().getByRole('button', { name: 'Save device' }).click()
  await expect(modal()).toBeHidden()
  expect(await storedCount(page)).toBe(19)
  await button(formulaName).click()
  await expect(panel().locator('img')).toHaveCount(0)
  await panel().getByText('<img src=x onerror=alert(1)>', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await expect(panel()).toHaveCount(0)

  // Export keeps formula-like text literal.
  const downloading = page.waitForEvent('download')
  await button('Export CSV').click()
  const csv = await readFile(await (await downloading).path(), 'utf8')
  expect(csv).toContain(`"'${formulaName}"`)

  // Invalid files and a valid row followed by an invalid row both leave the inventory unchanged.
  await button('Import CSV').click()
  await modal().getByLabel('CSV file').setInputFiles({ name: 'invalid.csv', mimeType: 'text/csv', buffer: Buffer.from('device_name,device_type\nInvalid,Laptop\n') })
  await modal().getByRole('alert').waitFor()
  expect(await storedCount(page)).toBe(19)
  const mixed = (await readFile(sampleCsv, 'utf8')).replace('Workshop Tablet,Mobile', 'Workshop Tablet,Unsupported')
  await modal().getByLabel('CSV file').setInputFiles({ name: 'mixed.csv', mimeType: 'text/csv', buffer: Buffer.from(mixed) })
  await modal().getByRole('alert').waitFor()
  await expect(modal().getByRole('button', { name: 'Import devices', exact: true })).toBeDisabled()
  expect(await storedCount(page)).toBe(19)
  await expectNoAxeViolations(page, 'import error')

  // The exported file round-trips.
  await modal().getByLabel('CSV file').setInputFiles({ name: 'roundtrip.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await modal().getByText('19 devices ready to import').waitFor()
  expect(await storedCount(page)).toBe(19)
  await close()

  // Import, then reload: records persist in this browser.
  await button('Import CSV').click()
  await modal().getByLabel('CSV file').setInputFiles(sampleCsv)
  await modal().getByText('3 devices ready to import').waitFor()
  await modal().getByRole('button', { name: 'Import 3 devices' }).click()
  await expect(modal()).toBeHidden()
  expect(await storedCount(page)).toBe(22)
  await page.reload()
  expect(await storedCount(page)).toBe(22)
  await goto('Devices')
  await page.getByRole('searchbox').fill('Mobile Pantry Laptop')
  await button('Mobile Pantry Laptop').waitFor()
  await page.getByRole('searchbox').clear()

  // Delete asks first (focus on Cancel); Cancel returns focus to the delete button.
  await button(formulaName).click()
  await panel().getByRole('button', { name: 'Delete device' }).click()
  await expect(panel().getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(panel().getByRole('group', { name: 'Confirm delete' })).toContainText('This cannot be undone.')
  await expectNoAxeViolations(page, 'delete confirmation')
  await panel().getByRole('button', { name: 'Cancel' }).click()
  await expect(panel().getByRole('button', { name: 'Delete device' })).toBeFocused()
  await panel().getByRole('button', { name: 'Delete device' }).click()
  await panel().getByRole('group', { name: 'Confirm delete' }).getByRole('button', { name: 'Delete device' }).click()
  await expect(panel()).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page.locator('.toast')).toHaveText('Device deleted.')
  expect(await storedCount(page)).toBe(21)

  await ui(page).resetDemo()
  await modal().getByRole('button', { name: 'Reset demo data' }).click()
  await expect(modal()).toBeHidden()
  await expect(page.locator('.toast')).toHaveText('Demo records restored.')
  expect(await storedCount(page)).toBe(18)
})

test('blocked browser storage keeps changes for the session and says so', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError') } })
  })
  await page.goto(demoUrl)
  await expect(page.getByRole('alert')).toContainText('Browser storage is unavailable or full.')
  const { modal, button } = ui(page)
  await button('Add device').click()
  await modal().getByLabel('Device name').fill('Session Laptop')
  await modal().getByRole('button', { name: 'Save device' }).click()
  await expect(page.locator('.toast')).toHaveText('Device added.')
  await expect(page.getByRole('button', { name: /Total devices/ })).toContainText('19')
})

test('unreadable saved records are preserved until a reset is confirmed', async ({ page }) => {
  await page.goto(demoUrl)
  await page.evaluate(() => localStorage.setItem('asset-security-dashboard.demo.v2', '{"version":2,"assets":"broken"}'))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Saved records could not be read')
  expect(await page.evaluate(() => localStorage.getItem('asset-security-dashboard.demo.v2'))).toBe('{"version":2,"assets":"broken"}')
})
