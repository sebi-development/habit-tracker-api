import { addDays, addMonths, addWeeks, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import { tz } from '@date-fns/tz'
import type { Frequency } from '../db/schema.ts'

// Periods are counted in the user's own timezone (an IANA name such as 'Europe/Bratislava'), so a
// day runs from the user's midnight to the user's midnight, daylight saving included.
// Nothing here reads the clock: a date goes in, a date comes out, which keeps it easy to test.
//
// date-fns hands back a timezone-aware date; `new Date(+value)` turns it into a plain instant again.
const toInstant = (value: Date) => new Date(+value)

// The first moment of the period (day, Monday-to-Sunday week, or month) that contains `date`.
//   daily, UTC                 2026-11-18 15:30Z  ->  2026-11-18 00:00Z
//   daily, Europe/Bratislava   2026-11-22 23:30Z  ->  2026-11-22 23:00Z  (already Monday 00:00 there)
export const startOfPeriod = (date: Date, frequency: Frequency, timeZone: string): Date => {
  const options = { in: tz(timeZone) }

  switch (frequency) {
    case 'daily':
      return toInstant(startOfDay(date, options))
    case 'weekly':
      return toInstant(startOfWeek(date, { ...options, weekStartsOn: 1 }))
    case 'monthly':
      return toInstant(startOfMonth(date, options))
  }
}

// The start of the period `count` periods after `start` (negative = before), in the same timezone.
// `start` must already be a period start, e.g. the result of startOfPeriod.
export const addPeriods = (start: Date, frequency: Frequency, count: number, timeZone: string): Date => {
  const options = { in: tz(timeZone) }
  const shift = { daily: addDays, weekly: addWeeks, monthly: addMonths }[frequency]

  // Adding keeps the wall-clock time. Where clocks jump at midnight (America/Santiago), a period can
  // start at 01:00, so the result has to be snapped back to the real start of its period.
  return startOfPeriod(shift(start, count, options), frequency, timeZone)
}
