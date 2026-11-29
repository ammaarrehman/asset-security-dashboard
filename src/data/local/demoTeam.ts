import type { Member } from '../../domain/followUps'

export const demoTeam = [
  { id: 'demo-operations', displayName: 'Sam (Operations)' },
  { id: 'demo-outreach', displayName: 'Alex (Outreach)' },
  { id: 'demo-programs', displayName: 'Jordan (Programs)' },
  { id: 'demo-facilities', displayName: 'Taylor (Facilities)' },
] as const satisfies readonly Member[]
