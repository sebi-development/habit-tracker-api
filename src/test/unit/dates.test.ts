import { parseInstant } from '../../utils/dates.ts'

describe('parseInstant', () => {
  // [description, value, timezone, expected]
  it.each([
    ['a date in UTC', '2026-11-01', 'UTC', '2026-11-01T00:00:00.000Z'],
    ['a winter date in Bratislava', '2026-11-01', 'Europe/Bratislava', '2026-10-31T23:00:00.000Z'],
    ['a summer date in Bratislava', '2026-07-01', 'Europe/Bratislava', '2026-06-30T22:00:00.000Z'],
    ['a date whose midnight is skipped', '2026-09-06', 'America/Santiago', '2026-09-06T04:00:00.000Z'],
    ['a UTC timestamp', '2026-11-01T00:00:00Z', 'Europe/Bratislava', '2026-11-01T00:00:00.000Z'],
    ['a timestamp with an offset', '2026-11-01T00:00:00+05:30', 'Europe/Bratislava', '2026-10-31T18:30:00.000Z'],
  ])('%s', (_description, value, timeZone, expected) => {
    expect(parseInstant(value, timeZone).toISOString()).toBe(expected)
  })
})
