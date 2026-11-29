import { expect, it } from 'vitest'
import { legacyDestination } from './legacyRoutes'

it.each([
  ['/inventory', '', '', '/devices'],
  ['/inventory/demo-1', '?q=First&status=attention', '', '/devices/demo-1?q=First&view=gaps'],
  ['/inventory', '?status=unknown&review=overdue&assignee=me', '', '/devices?review=overdue&assignee=me&view=verify'],
  ['/inventory', '?status=healthy&custody=outstanding', '#record', '/devices?status=healthy&custody=outstanding#record'],
  ['/inventory/encoded%2Fid', '?status=nonsense', '', '/devices/encoded%2Fid?status=nonsense'],
  ['/map', '?group=keeper', '', '/organization?group=keeper'],
  ['/follow-ups', '?status=done', '', '/work?status=done'],
  ['/it-work', '?ticket=123&view=mine', '', '/work?ticket=123&view=mine'],
  ['/team', '', '', '/settings/members'],
  ['/audit', '?q=device', '', '/activity?q=device'],
  ['/findings', '?category=patch', '', undefined],
  ['/devices', '?view=verify', '', undefined],
  ['/map/other', '', '', undefined],
  ['/auth/recover', '', '', undefined],
])('redirects or preserves %s%s%s', (path, query, hash, expected) => {
  expect(legacyDestination(path, query, hash)).toBe(expected)
})
