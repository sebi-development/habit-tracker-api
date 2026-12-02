import { parseISO } from 'date-fns'
import { tz } from '@date-fns/tz'

// Turns a validated date or timestamp into an exact moment.
//   '2026-11-01', Europe/Bratislava            ->  2026-10-31 23:00Z  (the user's midnight)
//   '2026-11-01T00:00:00Z', Europe/Bratislava  ->  2026-11-01 00:00Z  (already exact, taken as sent)
export const parseInstant = (value: string, timeZone: string): Date =>
  new Date(+parseISO(value, { in: tz(timeZone) }))
