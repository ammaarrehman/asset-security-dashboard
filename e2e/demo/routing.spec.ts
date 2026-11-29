import { demoPath, demoUrl, expect, openDemo, origin, storageKey, test, ui, v1StorageKey, v1Url } from '../fixtures'

// New in v2 Phase 1: addressable pages, filters, and devices; Back and Forward.

test('a device deep link opens its record over the inventory and closes to the inventory', async ({ page }) => {
  await openDemo(page, '/inventory/demo-1')
  const { panel } = ui(page)
  await expect(panel().getByRole('heading', { name: 'Outreach Laptop 03', level: 2 })).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Devices', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Outreach Laptop 03', exact: true })).toHaveAttribute('aria-current', 'true')
  await page.keyboard.press('Escape')
  await expect(panel()).toHaveCount(0)
  await expect(page).toHaveURL(demoUrl + '#/devices')
})

test('Back closes a device opened from the overview and returns focus to the device link', async ({ page }) => {
  await openDemo(page)
  const trigger = page.getByRole('button', { name: 'Review follow-up for Archive Workstation' })
  await trigger.click()
  await expect(page).toHaveURL(/#\/devices\/demo-16$/)
  await expect(ui(page).panel()).toBeVisible()
  await page.goBack()
  await expect(ui(page).panel()).toHaveCount(0)
  // Back returns to the entry the visitor arrived on: the demo's bare address.
  await expect(page).toHaveURL(/\/asset-security-dashboard\/demo\/(#\/)?$/)
  await expect(trigger).toBeFocused()
  await page.goForward()
  await expect(ui(page).panel().getByRole('heading', { name: 'Archive Workstation' })).toBeVisible()
})

test('filters live in the address, and Back and Forward move between pages and filters', async ({ page }) => {
  await openDemo(page)
  const { statusFilter, goto } = ui(page)
  await goto('Devices')
  await statusFilter(/With gaps/).click()
  await expect(page).toHaveURL(demoUrl + '#/devices?view=gaps')
  await page.getByRole('searchbox').fill('Laptop')
  await expect(page).toHaveURL(demoUrl + '#/devices?view=gaps&q=Laptop')
  await goto('Findings')
  await ui(page).categoryFilter(/Backup readiness/).click()
  await expect(page).toHaveURL(demoUrl + '#/findings?category=backup')

  await page.goBack()
  await expect(page).toHaveURL(demoUrl + '#/findings')
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Devices', level: 1 })).toBeVisible()
  await expect(statusFilter(/With gaps/)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('searchbox')).toHaveValue('Laptop')
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Findings', level: 1 })).toBeVisible()

  // A shared link reproduces the view; unknown values fall back to the unfiltered view.
  await page.goto(demoUrl + '#/findings?category=patch')
  await page.getByText('3 findings', { exact: true }).waitFor()
  await page.goto(demoUrl + '#/inventory?status=nonsense')
  await expect(statusFilter(/^All/)).toHaveAttribute('aria-pressed', 'true')
})

test('unknown addresses return to the overview', async ({ page }) => {
  await openDemo(page, '/no/such/page')
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible()
  await expect(page).toHaveURL(demoUrl + '#/')
})

test('the demo stores records under the v2 key only and requests nothing outside its path', async ({ page, context }) => {
  const requested: string[] = []
  context.on('request', (request) => requested.push(request.url()))
  await openDemo(page)
  await expect(page).toHaveTitle('OathX')
  await expect(page.locator('.sidebar .brand-name')).toHaveText('oathX')
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toMatchAriaSnapshot(`- text: OathX Demo · this browser only`)
  await ui(page).goto('Devices')
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([storageKey])
  expect(requested.every((url) => url.startsWith(origin + demoPath))).toBe(true)
})

test.describe('the original address', () => {
  test.use({ allowedPath: '/asset-security-dashboard/' })
  test('still serves the frozen v1 capstone and keeps its data separate after migration', async ({ page }) => {
    await page.goto(v1Url)
    await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible()
    await page.getByRole('navigation').getByRole('button', { name: 'Inventory', exact: true }).click()
    await expect(page.locator('tbody tr')).toHaveCount(18)
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([v1StorageKey])
    // The v1 page loads only its own files, never anything from the v2 demo.
    const v1Assets = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name))
    expect(v1Assets.some((url) => url.includes('/demo/'))).toBe(false)
    const before = await page.evaluate((key) => localStorage.getItem(key), v1StorageKey)
    await page.goto(demoUrl + '#/inventory')
    await expect(page.locator('tbody tr')).toHaveCount(18)
    await ui(page).button('Add device').click()
    await ui(page).modal().getByLabel('Device name').fill('V2-only device')
    await ui(page).modal().getByRole('button', { name: 'Save device' }).click()
    await expect(page.locator('tbody tr')).toHaveCount(19)
    expect(await page.evaluate((key) => localStorage.getItem(key), v1StorageKey)).toBe(before)
    await page.goto(v1Url)
    await page.getByRole('navigation').getByRole('button', { name: 'Inventory', exact: true }).click()
    await expect(page.locator('tbody tr')).toHaveCount(18)

  })
})

test('legacy Inventory and Follow-ups bookmarks preserve the selected filters', async ({ page }) => {
  await openDemo(page, '/inventory?status=unknown&q=Volunteer')
  await expect(page).toHaveURL(demoUrl + '#/devices?q=Volunteer&view=verify')
  await expect(ui(page).statusFilter(/^To verify/)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('searchbox')).toHaveValue('Volunteer')
  await page.goto(demoUrl + '#/follow-ups?status=done')
  await expect(page).toHaveURL(demoUrl + '#/work?status=done')
  await expect(page.getByRole('heading', { name: 'Work', level: 1 })).toBeVisible()
})
