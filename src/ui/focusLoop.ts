import type { KeyboardEvent } from 'react'

const focusable = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

/** Cycles through the available controls without sending focus to the browser UI. */
export function loopFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.defaultPrevented) return
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(focusable)]
    .filter((element) => element.getClientRects().length > 0 && !element.closest('[inert]'))
  if (!items.length) return
  const index = items.findIndex((element) => element === document.activeElement)
  const next = event.shiftKey
    ? (index <= 0 ? items.length - 1 : index - 1)
    : (index + 1) % items.length
  event.preventDefault()
  items[next].focus()
}
