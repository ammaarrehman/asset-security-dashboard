import path from 'node:path'
import { demoUrl, expect, expectNoAxeViolations, expectNoOverflow, openDemo, settle, storedCount, test, ui } from '../fixtures'

// Ported from scripts/verify-browser.mjs: the per-viewport pass over every page and dialog, on the v2 shell.
const viewports = { desktop: [1440, 900], laptop: [1280, 800], tablet: [768, 1024], mobile: [390, 844] } as const
const sampleCsv = path.resolve(import.meta.dirname, '../../public/sample-assets.csv')

test('the Home ring labels the scoped total while the selected device changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openDemo(page)
  const center = page.locator('.coverage-center')
  await expect(center.getByText('With gaps', { exact: true })).toBeVisible()
  await expect(center.locator('.coverage-denominator')).toBeVisible()
  const rows = page.getByRole('list', { name: 'Devices in priority order' }).locator(':scope > li')
  await rows.last().getByRole('button').first().click()
  await expect(center.locator('.coverage-number')).toHaveText('6')
  await expect(center.locator('.coverage-denominator')).toHaveText('of 18 devices')
  await expect(page.getByRole('table', { name: 'Device status by team' })).toBeVisible()
  const minimum = await page.locator('.home-device-context').first().evaluate((label) => parseFloat(getComputedStyle(label).fontSize))
  expect(minimum).toBeGreaterThanOrEqual(13)
})

for (const width of [320, 390]) {
  test(`the last Home recommendation stays reachable above mobile navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 })
    await openDemo(page)
    const last = page.getByRole('list', { name: 'Devices in priority order' }).locator(':scope > li').last()
    await last.getByRole('button').first().click()
    const action = last.getByRole('button', { name: /^Review (finding|follow-up) for / })
    await action.evaluate((element) => element.scrollIntoView({ block: 'end' }))
    const nav = await page.getByRole('navigation', { name: 'Primary navigation' }).boundingBox()
    const target = await action.boundingBox()
    expect(target!.y + target!.height).toBeLessThanOrEqual(nav!.y)
    await action.click()
    await expect(ui(page).panel()).toBeVisible()
  })
}

for (const [name, [width, height]] of Object.entries(viewports)) {
  test(`${name}: overview and inventory navigation, search and accessibility`, async ({ page, browserName }) => {
    const { button, nav, statusFilter } = ui(page)
    const drawer = width >= 600 && width < 900
    await page.setViewportSize({ width, height })
    await openDemo(page)
    expect(await storedCount(page)).toBe(18)

    // Skip link moves focus to the main region.
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
    expect(await page.getByRole('main').evaluate((main) =>
      main.getBoundingClientRect().top >= document.querySelector('.topbar')!.getBoundingClientRect().bottom)).toBe(true)
    await page.getByRole('main').evaluate((element) => element.blur())

    await expectNoAxeViolations(page, `${name}: overview`)
    await expectNoOverflow(page, `${name}: overview`)
    const priorities = page.getByRole('list', { name: 'Devices in priority order' })
    await expect(priorities.getByRole('listitem').first().getByRole('button', { name: 'Archive Workstation', exact: true })).toHaveAttribute('aria-expanded', 'true')
    await expect(priorities.locator(':scope > li')).toHaveCount(9)

    // Keyboard navigation: visible focus ring on the link, then on the page heading.
    if (drawer) {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await expect(nav('Home')).toBeVisible()
      await expectNoAxeViolations(page, `${name}: navigation drawer`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused()
      await ui(page).revealNavigation()
    }
    if (width < 600) {
      const more = button('More')
      await more.click()
      await expect(page.getByRole('dialog', { name: 'More navigation' })).toBeVisible()
      await expectNoAxeViolations(page, `${name}: More panel`)
      await page.keyboard.press('Escape')
      await expect(more).toBeFocused()
    }
    await nav('Home').focus()
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect(nav('Devices')).toBeFocused()
    await expect(nav('Devices')).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')
    const heading = page.getByRole('heading', { name: 'Devices', level: 1 })
    await expect(heading).toBeFocused()
    expect(await heading.evaluate((element) => {
      const style = getComputedStyle(element)
      const range = document.createRange()
      range.selectNodeContents(element)
      return [element.matches(':focus-visible'), style.outlineStyle, style.outlineWidth,
        Math.abs(element.getBoundingClientRect().width - range.getBoundingClientRect().width) < 2]
    })).toEqual([true, 'solid', '2px', true])
    await expectNoAxeViolations(page, `${name}: inventory`)
    await heading.evaluate((element) => element.blur())
    await expectNoOverflow(page, `${name}: inventory`)

    // Search and status filter.
    await page.getByRole('searchbox').fill('Windows')
    await page.getByText('Showing 1–7 of 7 devices (18 in inventory)').waitFor()
    await statusFilter(/With gaps/).click()
    await page.getByText('Showing 1–3 of 3 devices (18 in inventory)').waitFor()
    await page.getByRole('searchbox').clear()
    await statusFilter(/^All/).click()
    await page.getByRole('searchbox').fill('No fictional device matches this query')
    await page.getByRole('heading', { name: 'No matching devices' }).waitFor()
    await expectNoOverflow(page, `${name}: inventory empty`)
    await button('Clear filters').click()
  })

  test(`${name}: device panel and forms, keyboard paths and accessibility`, async ({ page }) => {
    const { modal, panel, button, close } = ui(page)
    await page.setViewportSize({ width, height })
    await openDemo(page, '/inventory')

    // Device panel, edit in place, and focus return.
    await button('Outreach Laptop 03').click()
    await panel().getByRole('heading', { name: 'Patches overdue' }).waitFor()
    await expectNoAxeViolations(page, `${name}: device panel`)
    await expectNoOverflow(page, `${name}: device panel`)
    await panel().getByRole('button', { name: 'Edit device' }).click()
    await expect(panel().locator('#asset-name')).toBeFocused()
    await expectNoAxeViolations(page, `${name}: edit in place`)
    await panel().getByRole('button', { name: 'Cancel' }).click()
    await expect(panel().getByRole('button', { name: 'Edit device' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(panel()).toHaveCount(0)
    await expect(button('Outreach Laptop 03')).toBeFocused()

    // Add: focus starts on the name, focus stays inside the dialog, validation is announced.
    await button('Add device').click()
    await expect(page.locator('#asset-name')).toBeFocused()
    await expectNoAxeViolations(page, `${name}: add device`)
    for (let step = 0; step < 16; step++) {
      await page.keyboard.press(step < 8 ? 'Tab' : 'Shift+Tab')
      expect(await modal().evaluate((element) => element.contains(document.activeElement)), 'modal focus escaped').toBe(true)
    }
    await modal().getByRole('button', { name: 'Save device' }).click()
    await modal().getByText('Enter a device name.').waitFor()
    await expect(modal().locator('#asset-name')).toBeFocused()
    await expectNoAxeViolations(page, `${name}: validation`)
    await close()
  })

  test(`${name}: CSV, findings and method accessibility`, async ({ page }) => {
    const { modal, button, categoryFilter, close, goto } = ui(page)
    await page.setViewportSize({ width, height })
    await openDemo(page, '/inventory')

    // CSV import preview does not change records until confirmed. Phones reach it through the CSV menu.
    if (width < 600) {
      await button('CSV actions').click()
      await page.getByRole('menuitem', { name: 'Import CSV' }).click()
    } else await button('Import CSV').click()
    await expectNoAxeViolations(page, `${name}: import`)
    await modal().getByLabel('CSV file').setInputFiles(sampleCsv)
    await modal().getByText('3 devices ready to import').waitFor()
    expect(await storedCount(page)).toBe(18)
    await expectNoAxeViolations(page, `${name}: import preview`)
    await close()

    // Findings and the category filter.
    await goto('Findings')
    await expectNoAxeViolations(page, `${name}: findings`)
    await expectNoOverflow(page, `${name}: findings`)
    await categoryFilter(/Patch management/).click()
    await page.getByText('3 findings', { exact: true }).waitFor()

    // How findings work, with the relationship diagram: lines on wide layouts, a stacked trace on narrow ones.
    await page.goto(demoUrl + '#/method')
    await settle(page)
    const diagram = page.locator('.flow-map')
    await diagram.waitFor()
    await expectNoAxeViolations(page, `${name}: how findings work`)
    await expectNoOverflow(page, `${name}: how findings work`)
    if (width >= 1024) await expect.poll(() => page.locator('.flow-line').count()).toBeGreaterThanOrEqual(20)
    else await expect(page.locator('.flow-links')).toHaveCSS('display', 'none')
    await diagram.getByRole('button', { name: /^Backup readiness/ }).click()
    await expect(diagram.getByRole('button', { name: /^Backup readiness/ })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('group', { name: 'Selected trace: Backup readiness' }).getByRole('button', { name: 'Community Room Tablet' }).waitFor()

    await ui(page).resetDemo()
    await expectNoAxeViolations(page, `${name}: reset confirmation`)
    await close()
  })
}

test('pointer navigation focuses the heading with the browser’s focus indicator', async ({ page, browserName }) => {
  await openDemo(page)
  await ui(page).goto('Devices')
  const heading = page.locator('h1')
  const [focusVisible, outline] = await heading.evaluate((element) => [element.matches(':focus-visible'), getComputedStyle(element).outlineStyle])
  if (browserName === 'chromium') expect(focusVisible).toBe(false)
  expect(outline).toBe(focusVisible ? 'solid' : 'none')
})

for (const scheme of ['light', 'dark'] as const) {
  for (const hash of ['/', '/inventory', '/inventory/demo-4', '/findings', '/follow-ups', '/method']) {
    test(`${scheme} theme from the system setting passes axe at ${hash}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await openDemo(page, hash)
      if (hash === '/method') await page.locator('.flow-map').waitFor()
      await expectNoAxeViolations(page, `${scheme} ${hash}`)
    })
  }
}

test('the theme menu overrides the system and is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await openDemo(page)
  await page.getByRole('button', { name: 'Theme' }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Match system' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'Theme' })).toBeFocused()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 11, 12)')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expectNoAxeViolations(page, 'dark override')
})

test('the sidebar collapses to a named icon rail and stays collapsed', async ({ page }) => {
  await openDemo(page)
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await expect(page.locator('.app')).toHaveAttribute('data-rail', '')
  await expect(ui(page).nav('Devices')).toBeVisible()
  await page.reload()
  await expect(page.locator('.app')).toHaveAttribute('data-rail', '')
  await expectNoAxeViolations(page, 'rail')
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await expect(page.locator('.app')).not.toHaveAttribute('data-rail', '')
})
