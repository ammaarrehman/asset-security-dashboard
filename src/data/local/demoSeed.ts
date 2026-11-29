import { dateDaysAgo, dateKey, emptyAsset } from '../../domain/assets'
import type { Asset, AssetInput } from '../../domain/assets'
import type { FollowUp } from '../../domain/followUps'
import { demoTeam } from './demoTeam'

const devices: Array<[string, AssetInput['type'], string, string, number | null, Partial<AssetInput>?]> = [
  ['Outreach Laptop 03', 'Laptop', 'Windows 11', 'Outreach', 14, { patch: 'Overdue', notes: 'Used for off-site enrollment. Arrange an update window after the next intake session.' }],
  ['Finance Desktop 01', 'Desktop', 'Windows 11', 'Finance', 8, { notes: 'Office workstation for grant and budget reporting.' }],
  ['Volunteer Tablet 02', 'Mobile', 'iPadOS', 'Volunteer Services', null, { endpoint: 'Unknown', backup: 'Unknown' }],
  ['Intake Laptop 01', 'Laptop', 'Windows 11', 'Client Services', 25, { endpoint: 'Missing', backup: 'Disabled' }],
  ['Operations Laptop 02', 'Laptop', 'macOS', 'Operations', 6],
  ['Shared File Server', 'Server', 'Ubuntu LTS', 'IT Support', 116],
  ['Training Desktop 02', 'Desktop', 'Windows 11', 'Programs', 33],
  ['Warehouse Laptop 01', 'Laptop', 'ChromeOS', 'Food Distribution', 37, { backup: 'Unknown' }],
  ['Guest Wi-Fi Gateway', 'Network', 'Managed firmware', 'Facilities', 19, { patch: 'Overdue' }],
  ['Donor Relations Laptop', 'Laptop', 'macOS', 'Development', 22],
  ['Reception Desktop', 'Desktop', 'Windows 11', 'Administration', 9],
  ['Community Room Tablet', 'Mobile', 'Android', 'Programs', 32, { backup: 'Disabled' }],
  ['Admin Laptop 04', 'Laptop', 'Windows 11', 'Administration', 18],
  ['Donation Portal Server', 'Server', 'Debian', 'IT Support', 41, { endpoint: 'Unknown' }],
  ['Distribution Phone 01', 'Mobile', 'Android', 'Food Distribution', 11],
  ['Archive Workstation', 'Desktop', 'Windows 11', 'Finance', 122, { patch: 'Overdue', backup: 'Disabled' }],
  ['Main Office Switch', 'Network', 'Managed firmware', 'Facilities', 40],
  ['Check-in Kiosk', 'Other', 'ChromeOS Flex', 'Client Services', 16],
]

export function makeDemoAssets(today = dateKey()): Asset[] {
  return devices.map(([name, type, os, owner, age, overrides], index) => ({
    ...emptyAsset, name, type, os, owner,
    endpoint: 'Enabled',
    patch: 'Up to date',
    backup: 'Enabled',
    reviewed: age === null ? '' : dateDaysAgo(today, age),
    ...overrides,
    id: `demo-${index + 1}`,
    demo: true,
  }))
}

/** Samples track work against existing fictional findings. Dates are relative to the demo clock. */
export function makeDemoFollowUps(today: string): FollowUp[] {
  const timestamp = today + 'T00:00:00.000Z'
  const samples: Omit<FollowUp, 'version' | 'createdAt' | 'updatedAt'>[] = [
    { id: 'demo-task-1', assetId: 'demo-1', category: 'patch', status: 'in_progress', assignedTo: demoTeam[0].id,
      dueOn: dateDaysAgo(today, -5), note: 'Coordinate an update window after the next intake session.' },
    { id: 'demo-task-2', assetId: 'demo-16', category: 'backup', status: 'blocked', assignedTo: demoTeam[1].id,
      dueOn: dateDaysAgo(today, 2), note: 'Waiting for access to the backup destination.' },
    { id: 'demo-task-3', assetId: 'demo-16', category: 'patch', status: 'open', assignedTo: demoTeam[2].id,
      dueOn: null, note: 'Agree on a time to apply updates with Finance.' },
  ]
  return samples.map((item) => ({ ...item, version: 1, createdAt: timestamp, updatedAt: timestamp }))
}
