import { expect, expectNoAxeViolations, expectNoOverflow, openDemo, test, ui } from '../fixtures'

// Ported from scripts/verify-browser.mjs: 320px reflow, both sides of the mobile breakpoint,
// and the reduced-motion preference.

test('320px: no sideways scrolling, and the editor scrolls with its actions visible', async ({ page }) => {
  const { modal, button, goto, close } = ui(page)
  await page.setViewportSize({ width: 320, height: 780 })
  await openDemo(page)
  await goto('Devices')
  await expectNoOverflow(page, '320: inventory')
  await button('Add device').click()
  expect(await modal().locator('.modal-body').evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  const [dialog, footer] = await Promise.all([modal().boundingBox(), modal().locator('.modal-footer').boundingBox()])
  expect(dialog!.y).toBeGreaterThanOrEqual(0)
  expect(dialog!.y + dialog!.height).toBeLessThanOrEqual(780)
  expect(footer!.y + footer!.height).toBeLessThanOrEqual(dialog!.y + dialog!.height + 0.5)
  await close()
})

for (const width of [600, 621, 640, 660, 680, 700]) {
  test(`${width}px: pages reflow and a scrolling table stays keyboard operable`, async ({ page }) => {
    const { button, goto, close } = ui(page)
    await page.setViewportSize({ width, height: 900 })
    await openDemo(page)
    await goto('Devices')
    await expectNoOverflow(page, `${width}: inventory`, true)
    const table = page.getByRole('region', { name: 'Asset table' })
    if (await table.evaluate((element) => element.scrollWidth > element.clientWidth)) {
      await table.focus()
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
      await table.evaluate((element) => { element.scrollLeft = 0 })
    }
    await expectNoAxeViolations(page, `${width}px: inventory reflow`)
    await button('Add device').click()
    await expectNoOverflow(page, `${width}: add asset`, true)
    await close()
    await goto('Home')
    await expectNoOverflow(page, `${width}: overview`, true)
    await goto('Findings')
    await expectNoOverflow(page, `${width}: findings`, true)
  })
}

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('nothing animates or transitions', async ({ page }) => {
    await openDemo(page)
    const motion = await page.evaluate(() => {
      const seconds = (value: string) => Math.max(...value.split(',').map((part) => parseFloat(part) * (part.trim().endsWith('ms') ? 0.001 : 1)))
      const styles = [...document.querySelectorAll('*')].map((element) => getComputedStyle(element))
      return {
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        animation: Math.max(...styles.map((style) => seconds(style.animationDuration))),
        transition: Math.max(...styles.map((style) => seconds(style.transitionDuration))),
      }
    })
    expect(motion.reduced).toBe(true)
    expect(motion.animation).toBeLessThanOrEqual(0.001)
    expect(motion.transition).toBeLessThanOrEqual(0.001)
  })
})

test('nothing animates on page load, and every animation is finite', async ({ page }) => {
  await openDemo(page)
  expect(await page.evaluate(() => document.getAnimations().length), 'load-time animations').toBe(0)
  await page.goto(page.url().replace(/#.*$/, '') + '#/method')
  expect(await page.evaluate(() => document.getAnimations()
    .filter((animation) => animation.effect?.getComputedTiming().iterations === Infinity).length)).toBe(0)
})
