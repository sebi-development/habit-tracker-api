import { and, count, eq, gte, lt } from 'drizzle-orm'
import type db from '../db/connection.ts'
import { entries, habits, users } from '../db/schema.ts'
import { AppError } from '../utils/errors.ts'
import { HTTP } from '../utils/httpStatus.ts'
import { ownedBy } from '../utils/ownership.ts'
import { addPeriods, startOfPeriod } from '../utils/periods.ts'

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

// The lock makes completions of one habit take turns, so a count made after it can't be stale
export const lockOwnHabit = async (tx: Transaction, habitId: string, userId: string) => {
  const [habit] = await tx
    .select({
      id: habits.id,
      frequency: habits.frequency,
      targetCount: habits.targetCount,
      timezone: users.timezone,
    })
    .from(habits)
    .innerJoin(users, eq(users.id, habits.userId))
    .where(ownedBy(habits, habitId, userId))
    .for('update', { of: habits })

  return habit
}

type LockedHabit = Awaited<ReturnType<typeof lockOwnHabit>>

// `movedFrom` is the current date of an entry being moved: staying in its period adds nothing
export const assertRoomInPeriod = async (tx: Transaction, habit: LockedHabit, date: Date, movedFrom?: Date) => {
  const start = startOfPeriod(date, habit.frequency, habit.timezone)
  const end = addPeriods(start, habit.frequency, 1, habit.timezone)

  if (movedFrom && movedFrom >= start && movedFrom < end) return

  const [{ total }] = await tx
    .select({ total: count() })
    .from(entries)
    .where(and(
      eq(entries.habitId, habit.id),
      gte(entries.completionDate, start),
      lt(entries.completionDate, end),
    ))

  if (total >= (habit.targetCount ?? 1)) {
    throw new AppError(HTTP.CONFLICT, 'The target for this period is already reached')
  }
}
