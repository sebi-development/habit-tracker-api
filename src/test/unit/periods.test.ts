import { addPeriods, skippedPeriodBetween, startOfPeriod } from '../../utils/periods.ts'

// No HTTP and no database here: plain functions, plain dates.
const utc = (iso: string) => new Date(iso)
const BA = 'Europe/Bratislava' // UTC+1 in winter, UTC+2 in summer

describe('startOfPeriod', () => {
  // [description, input, frequency, timezone, expected start]
  it.each([
    ['a daily period starts at midnight', '2026-11-18T15:30:00.000Z', 'daily', 'UTC', '2026-11-18T00:00:00.000Z'],
    ['midnight is its own daily start', '2026-11-18T00:00:00.000Z', 'daily', 'UTC', '2026-11-18T00:00:00.000Z'],
    ['the last millisecond of a day is still that day', '2026-11-18T23:59:59.999Z', 'daily', 'UTC', '2026-11-18T00:00:00.000Z'],

    ['a Wednesday belongs to the week of its Monday', '2026-11-18T09:00:00.000Z', 'weekly', 'UTC', '2026-11-16T00:00:00.000Z'],
    ['a Monday is its own week start', '2026-11-16T10:00:00.000Z', 'weekly', 'UTC', '2026-11-16T00:00:00.000Z'],
    ['a Sunday belongs to the week BEFORE it (weeks start on Monday)', '2026-11-22T23:00:00.000Z', 'weekly', 'UTC', '2026-11-16T00:00:00.000Z'],
    ['a week can start in the previous month', '2026-12-02T12:00:00.000Z', 'weekly', 'UTC', '2026-11-30T00:00:00.000Z'],
    ['a week can start in the previous year', '2027-01-01T12:00:00.000Z', 'weekly', 'UTC', '2026-12-28T00:00:00.000Z'],

    ['a monthly period starts on the 1st', '2026-11-18T15:30:00.000Z', 'monthly', 'UTC', '2026-11-01T00:00:00.000Z'],
    ['the last millisecond of a month is still that month', '2026-11-30T23:59:59.999Z', 'monthly', 'UTC', '2026-11-01T00:00:00.000Z'],
    ['the first moment of a month starts it', '2026-12-01T00:00:00.000Z', 'monthly', 'UTC', '2026-12-01T00:00:00.000Z'],

    // Bratislava: the same instant can be a different day, week or month than in UTC.
    ['Sunday 23:30 UTC is already Monday in Bratislava', '2026-11-22T23:30:00.000Z', 'daily', BA, '2026-11-22T23:00:00.000Z'],
    ['...so it already belongs to the NEXT week there', '2026-11-22T23:30:00.000Z', 'weekly', BA, '2026-11-22T23:00:00.000Z'],
    ['Sunday 23:30 in Bratislava still belongs to its own week', '2026-11-22T22:30:00.000Z', 'weekly', BA, '2026-11-15T23:00:00.000Z'],
    ['Nov 30 23:30 UTC is already December in Bratislava', '2026-11-30T23:30:00.000Z', 'monthly', BA, '2026-11-30T23:00:00.000Z'],
    ['in summer Bratislava is UTC+2', '2026-07-15T12:00:00.000Z', 'daily', BA, '2026-07-14T22:00:00.000Z'],
  ] as const)('%s', (_description, input, frequency, timeZone, expected) => {
    expect(startOfPeriod(utc(input), frequency, timeZone).toISOString()).toBe(expected)
  })
})

describe('addPeriods', () => {
  // [description, start, frequency, count, timezone, expected]
  it.each([
    ['one day later', '2026-11-18T00:00:00.000Z', 'daily', 1, 'UTC', '2026-11-19T00:00:00.000Z'],
    ['one day earlier', '2026-11-18T00:00:00.000Z', 'daily', -1, 'UTC', '2026-11-17T00:00:00.000Z'],
    ['a day over a month end', '2026-11-30T00:00:00.000Z', 'daily', 1, 'UTC', '2026-12-01T00:00:00.000Z'],

    ['one week later', '2026-11-16T00:00:00.000Z', 'weekly', 1, 'UTC', '2026-11-23T00:00:00.000Z'],
    ['one week earlier', '2026-11-16T00:00:00.000Z', 'weekly', -1, 'UTC', '2026-11-09T00:00:00.000Z'],
    ['a week over a year end', '2026-12-28T00:00:00.000Z', 'weekly', 1, 'UTC', '2027-01-04T00:00:00.000Z'],

    ['one month later', '2026-11-01T00:00:00.000Z', 'monthly', 1, 'UTC', '2026-12-01T00:00:00.000Z'],
    ['a month over a year end', '2026-12-01T00:00:00.000Z', 'monthly', 1, 'UTC', '2027-01-01T00:00:00.000Z'],
    ['one month earlier over a year start', '2026-01-01T00:00:00.000Z', 'monthly', -1, 'UTC', '2025-12-01T00:00:00.000Z'],
    ['twelve months later', '2026-11-01T00:00:00.000Z', 'monthly', 12, 'UTC', '2027-11-01T00:00:00.000Z'],

    // Daylight saving in Bratislava: a "day" is not always 24 hours.
    ['the spring-forward day has 23 hours', '2026-03-28T23:00:00.000Z', 'daily', 1, BA, '2026-03-29T22:00:00.000Z'],
    ['the fall-back day has 25 hours', '2026-10-24T22:00:00.000Z', 'daily', 1, BA, '2026-10-25T23:00:00.000Z'],
    ['a month in Bratislava, November to December', '2026-10-31T23:00:00.000Z', 'monthly', 1, BA, '2026-11-30T23:00:00.000Z'],

    // Chile's clocks jump from 00:00 to 01:00 on 6 September, so that day starts at 01:00.
    ['back from a day that starts at 01:00', '2026-09-06T04:00:00.000Z', 'daily', -1, 'America/Santiago', '2026-09-05T04:00:00.000Z'],
    ['forward from a day that starts at 01:00', '2026-09-06T04:00:00.000Z', 'daily', 1, 'America/Santiago', '2026-09-07T03:00:00.000Z'],
  ] as const)('%s', (_description, start, frequency, count, timeZone, expected) => {
    expect(addPeriods(utc(start), frequency, count, timeZone).toISOString()).toBe(expected)
  })
})

describe('skippedPeriodBetween', () => {
  // Walks through 2024 to 2027: leap day, every month length, every clock change.
  it.each(
    (['daily', 'weekly', 'monthly'] as const).flatMap((frequency) =>
      ['UTC', BA, 'America/Santiago', 'Australia/Lord_Howe'].map((timeZone) => [frequency, timeZone] as const))
  )('tells neighbours from gaps: %s in %s', (frequency, timeZone) => {
    const end = Date.UTC(2028, 0, 1)
    const starts = [startOfPeriod(utc('2024-01-01T12:00:00Z'), frequency, timeZone)]
    while (+starts.at(-1)! < end) starts.push(addPeriods(starts.at(-1)!, frequency, 1, timeZone))

    const wrong = starts.filter((start, i) =>
      skippedPeriodBetween(+start, +start, frequency) ||
      (i >= 1 && skippedPeriodBetween(+starts[i - 1], +start, frequency)) ||
      (i >= 2 && !skippedPeriodBetween(+starts[i - 2], +start, frequency)))

    expect(starts.length).toBeGreaterThan(40)
    expect(wrong).toEqual([])
  })
})
