import { skippedPeriodBetween, startOfPeriod } from './periods.ts'
import type { Frequency } from '../db/schema.ts'

export type StreakInput = {
  completionDates: Date[] // every completion of ONE habit, in any order
  frequency: Frequency
  targetCount: number // completions needed for a period to count as "done"
  timeZone: string // the user's IANA timezone
  now: Date // passed in, never read from the clock, so tests can pick "today"
}

export type Streaks = {
  currentStreak: number
  longestStreak: number
  completionsThisPeriod: number
}

type Period = { start: number; count: number } // `start` in milliseconds

// [18th 12:00, 17th 20:00, 17th 08:00]  ->  [{ 18th, count: 1 }, { 17th, count: 2 }]
// `times` must be newest first. Only the first completion of each period needs date math.
const groupByPeriod = (times: number[], toPeriodStart: (time: number) => number): Period[] =>
  times.reduce<Period[]>((periods, time) => {
    const current = periods.at(-1)

    if (current && time >= current.start) current.count++
    else periods.push({ start: toPeriodStart(time), count: 1 })

    return periods
  }, [])

// [18th, 17th, 15th, 14th, 13th, 12th]  ->  [2, 4]
// `starts` must be newest first, so the first length belongs to the most recent streak.
const getStreakLengths = (starts: number[], frequency: Frequency): number[] =>
  starts.reduce<number[]>((lengths, start, i) => {
    const continuesStreak = i > 0 && !skippedPeriodBetween(start, starts[i - 1], frequency)

    if (continuesStreak) lengths[lengths.length - 1]++
    else lengths.push(1)

    return lengths
  }, [])

export const computeStreaks = ({ completionDates, frequency, targetCount, timeZone, now }: StreakInput): Streaks => {
  if (completionDates.length === 0) return { currentStreak: 0, longestStreak: 0, completionsThisPeriod: 0 }

  const toPeriodStart = (time: number) => startOfPeriod(new Date(time), frequency, timeZone).getTime()

  const newestFirst = completionDates.map((date) => date.getTime()).sort((a, b) => b - a)

  const thisPeriod = toPeriodStart(now.getTime())
  const periods = groupByPeriod(newestFirst, toPeriodStart)
  const doneStarts = periods.filter(({ count }) => count >= targetCount).map(({ start }) => start)
  const streakLengths = getStreakLengths(doneStarts, frequency)

  // Last period still counts: this one may not be done YET.
  const isActive = doneStarts.length > 0 && !skippedPeriodBetween(doneStarts[0], thisPeriod, frequency)

  return {
    currentStreak: isActive ? streakLengths[0] : 0,
    longestStreak: Math.max(0, ...streakLengths), // the 0 covers "no streaks": Math.max() is -Infinity
    completionsThisPeriod: periods[0].start === thisPeriod ? periods[0].count : 0,
  }
}
