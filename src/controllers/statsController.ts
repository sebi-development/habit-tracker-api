import type { Response } from 'express'
import { desc } from 'drizzle-orm'
import db from '../db/connection.ts'
import { entries, habits } from '../db/schema.ts'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import type { HabitParams } from '../validation/habits.ts'
import { AppError } from '../utils/errors.ts'
import { HTTP } from '../utils/httpStatus.ts'
import { ownedBy } from '../utils/ownership.ts'
import { computeStreaks } from '../utils/streaks.ts'

export async function getHabitStats(req: AuthenticatedRequest<HabitParams>, res: Response) {
  const habit = await db.query.habits.findFirst({
    where: ownedBy(habits, req.params.id, req.user!.id),
    columns: { frequency: true, targetCount: true },
    with: {
      user: { columns: { timezone: true } },
      entries: {
        columns: { completionDate: true },
        orderBy: [desc(entries.completionDate)],
      },
    },
  })

  if (!habit) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

  const dates = habit.entries.map((entry) => entry.completionDate)
  const streaks = computeStreaks({
    completionDates: dates,
    frequency: habit.frequency,
    targetCount: habit.targetCount ?? 1,
    timeZone: habit.user.timezone,
    now: new Date(),
  })

  res.json({
    stats: {
      ...streaks,
      totalCompletions: dates.length,
      lastCompletedAt: dates.at(0) ?? null,
    },
  })
}
