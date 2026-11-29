import { expect, expectNoAxeViolations, expectNoOverflow, openDemo, test } from '../fixtures'

for (const [path, label, target] of [
  ['/devices', 'Security status filter', /^Review overdue/],
  ['/findings', 'Finding category', /^Review recency/],
] as const) {
  test(`${label} exposes clipped options without widening the phone page`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await openDemo(page, path)
    const strip = page.getByRole('group', { name: label, exact: true })
    const more = page.getByRole('button', { name: 'Show more options for ' + label })
    await expect(more).toBeVisible()
    await more.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => strip.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
    const last = strip.getByRole('button', { name: target })
    await last.focus()
    await page.keyboard.press('Enter')
    await expect(last).toHaveAttribute('aria-pressed', 'true')
    await expect(last).toBeInViewport()
    await expectNoOverflow(page, label)
    await expectNoAxeViolations(page, label)
  })
}
