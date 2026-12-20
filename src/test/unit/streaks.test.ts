import { computeStreaks, type StreakInput } from '../../utils/streaks.ts'
import { startOfPeriod } from '../../utils/periods.ts'

// The real function, wrapped so the tests can count how often it is called.
vi.mock('../../utils/periods.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/periods.ts')>()
  return { ...actual, startOfPeriod: vi.fn(actual.startOfPeriod) }
})

// 2026-11-18 is a Wednesday.
const NOW = new Date('2026-11-18T12:00:00Z')
const BA = 'Europe/Bratislava' // UTC+1 in winter, UTC+2 in summer

// A plain day ('2026-11-18') means noon UTC; a full timestamp is used as written.
const dates = (...values: string[]) =>
  values.map((value) => new Date(value.includes('T') ? value : `${value}T12:00:00Z`))

const run = (completionDates: Date[], overrides: Partial<StreakInput> = {}) =>
  computeStreaks({ completionDates, frequency: 'daily', targetCount: 1, timeZone: 'UTC', now: NOW, ...overrides })

describe('step A: completionsThisPeriod', () => {
  it('is all zeros without completions', () => {
    expect(run([])).toEqual({ currentStreak: 0, longestStreak: 0, completionsThisPeriod: 0 })
  })

  it('counts only the completions of the current period', () => {
    const result = run(dates('2026-11-18T08:00:00Z', '2026-11-18T09:00:00Z', '2026-11-17'))

    expect(result.completionsThisPeriod).toBe(2)
  })
})

describe('step B: currentStreak', () => {
  it('counts consecutive days up to today', () => {
    expect(run(dates('2026-11-18', '2026-11-17', '2026-11-16')).currentStreak).toBe(3)
  })

  it('is not broken by today not being done yet', () => {
    expect(run(dates('2026-11-17', '2026-11-16')).currentStreak).toBe(2)
  })

  it('is 0 when yesterday was missed and today is not done', () => {
    expect(run(dates('2026-11-16', '2026-11-15')).currentStreak).toBe(0)
  })

  it('stops at the first gap', () => {
    expect(run(dates('2026-11-18', '2026-11-17', '2026-11-15')).currentStreak).toBe(2)
  })

  it('does not care about the order of the input', () => {
    expect(run(dates('2026-11-16', '2026-11-18', '2026-11-17')).currentStreak).toBe(3)
  })

  it('counts several completions on one day as one day', () => {
    const result = run(dates('2026-11-18T08:00:00Z', '2026-11-18T09:00:00Z', '2026-11-18T10:00:00Z'))

    expect(result.currentStreak).toBe(1)
  })

  it('counts a completion at exactly midnight towards that day', () => {
    const completions = dates('2026-11-18T00:00:00.000Z', '2026-11-18T09:00:00Z')

    const result = run(completions, { targetCount: 2 })

    expect(result).toEqual({ currentStreak: 1, longestStreak: 1, completionsThisPeriod: 2 })
  })

  it('only counts days that reached the target', () => {
    // 18th: 1 of 2 (not done yet), 17th: 2, 16th: 2, 15th: 1 (missed)
    const completions = dates(
      '2026-11-18',
      '2026-11-17T08:00:00Z', '2026-11-17T09:00:00Z',
      '2026-11-16T08:00:00Z', '2026-11-16T09:00:00Z',
      '2026-11-15',
    )

    expect(run(completions, { targetCount: 2 })).toEqual({ currentStreak: 2, longestStreak: 2, completionsThisPeriod: 1 })
  })
})

describe('step C: longestStreak', () => {
  it('remembers an older run that was longer than the current one', () => {
    const completions = dates('2026-11-18', '2026-11-17', '2026-11-10', '2026-11-09', '2026-11-08', '2026-11-07')

    expect(run(completions)).toMatchObject({ currentStreak: 2, longestStreak: 4 })
  })

  it('survives a broken current streak', () => {
    expect(run(dates('2026-11-02', '2026-11-01', '2026-10-31'))).toMatchObject({ currentStreak: 0, longestStreak: 3 })
  })
})

describe('weekly, monthly and timezones', () => {
  it('counts Monday-to-Sunday weeks', () => {
    // this week (from 16th), last week (Sunday the 15th), the week before (Monday the 2nd)
    const result = run(dates('2026-11-18', '2026-11-15', '2026-11-02'), { frequency: 'weekly' })

    expect(result).toMatchObject({ currentStreak: 3, longestStreak: 3, completionsThisPeriod: 1 })
  })

  it('counts calendar months', () => {
    // November, October, (September missed), August
    const result = run(dates('2026-11-01', '2026-10-31', '2026-08-15'), { frequency: 'monthly' })

    expect(result).toMatchObject({ currentStreak: 2, longestStreak: 2 })
  })

  it.each([
    // the same two instants: 00:30 on the 17th and 18th in Bratislava, but the 16th and 17th in UTC
    [BA, 1],
    ['UTC', 0],
  ])('decides which day is "today" in %s', (timeZone, completionsThisPeriod) => {
    const result = run(dates('2026-11-16T23:30:00Z', '2026-11-17T23:30:00Z'), { timeZone })

    expect(result).toMatchObject({ currentStreak: 2, completionsThisPeriod })
  })

  it('keeps the streak across the 23-hour day when clocks jump forward', () => {
    // 00:30 in Bratislava on 28, 29 and 30 March 2026
    const completions = dates('2026-03-27T23:30:00Z', '2026-03-28T23:30:00Z', '2026-03-29T22:30:00Z')

    const result = run(completions, { timeZone: BA, now: new Date('2026-03-30T10:00:00Z') })

    expect(result).toMatchObject({ currentStreak: 3, longestStreak: 3 })
  })

  it('keeps the streak where clocks jump at midnight', () => {
    // noon in Santiago on 5, 6 and 7 September 2026; the 6th starts at 01:00
    const completions = dates('2026-09-05T16:00:00Z', '2026-09-06T15:00:00Z', '2026-09-07T15:00:00Z')

    const result = run(completions, { timeZone: 'America/Santiago', now: new Date('2026-09-07T18:00:00Z') })

    expect(result).toMatchObject({ currentStreak: 3, longestStreak: 3 })
  })
})

describe('amount of date math', () => {
  beforeEach(() => vi.mocked(startOfPeriod).mockClear())

  it('does none without completions', () => {
    run([])

    expect(startOfPeriod).not.toHaveBeenCalled()
  })

  it('depends on the number of periods, not the number of completions', () => {
    // 3 days in a row with 100 completions each
    const completions = ['16', '17', '18'].flatMap((day) =>
      Array.from({ length: 100 }, (_, minute) => new Date(Date.UTC(2026, 10, Number(day), 8, minute))))

    expect(run(completions).currentStreak).toBe(3)
    // once for today, once for each of the 3 days
    expect(startOfPeriod).toHaveBeenCalledTimes(4)
  })

  it('does not modify the input', () => {
    const completions = dates('2026-11-16', '2026-11-18', '2026-11-17')
    const copy = [...completions]

    run(completions)

    expect(completions).toEqual(copy)
  })
})
